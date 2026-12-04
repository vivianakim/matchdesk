-- 가이드북 보내기 없애기: 통역사는 보고 전에 가이드북을 이미 봐요. 답변은 병원처럼 답변 템플릿으로 보내요
-- 지난 기록은 가이드북 항목을 가리키니 지워요 (다시 시드하면 템플릿 기록이 들어와요)
delete from ticket_replies where draft_kind = 'guide';
delete from notifications where kind = 'guide_sent';

alter table ticket_replies drop column draft_kind;
comment on column ticket_replies.draft_id is '사용한 답변 템플릿 id';

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'reply_sent'));

drop function send_ticket_reply(uuid, text, text, text, text);

create function send_ticket_reply(p_ticket_id uuid, p_draft_id text, p_method text, p_text text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t tickets%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
begin
  select * into v_t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'ticket_not_found' using hint = '문의를 찾을 수 없어요';
  end if;
  if v_t.status = 'resolved' then
    raise exception 'ticket_already_resolved' using hint = '이미 처리한 문의예요';
  end if;
  if exists (select 1 from ticket_replies where ticket_id = p_ticket_id) then
    raise exception 'reply_already_sent' using hint = '이미 답변을 보냈어요';
  end if;
  if p_method not in ('as_is', 'edited', 'direct', 'no_draft') then
    raise exception 'invalid_method' using hint = '보내는 방식을 골라 주세요';
  end if;
  if length(trim(coalesce(p_text, ''))) = 0 then
    raise exception 'reply_required' using hint = '답변을 적어 주세요';
  end if;
  if p_method in ('as_is', 'edited') and p_draft_id is null then
    raise exception 'draft_required' using hint = '초안을 찾을 수 없어요';
  end if;

  insert into ticket_replies (ticket_id, draft_id, method, sent_text, demo_at)
  values (p_ticket_id, p_draft_id, p_method, trim(p_text), v_now);

  update tickets
     set status = case when status = 'open' then 'in_progress' else status end
   where id = p_ticket_id;

  -- 통역사가 놓치지 않도록 닫을 때까지 남는 알림으로 보내요. 병원은 파트너 채널로 보낸다고 가정해요
  if v_t.interpreter_id is not null then
    insert into notifications (kind, severity, audience, request_id, interpreter_id, params, demo_at)
    values ('reply_sent', 'warning', 'interpreter', v_t.request_id, v_t.interpreter_id,
            jsonb_build_object('ticket_id', p_ticket_id), v_now);
  end if;
end;
$$;

revoke all on function send_ticket_reply(uuid, text, text, text) from public, anon, authenticated;
grant execute on function send_ticket_reply(uuid, text, text, text) to service_role;

-- 시드 함수: 없앤 칸을 빼고 다시 정의
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate improvement_actions, doc_edits, guide_deflections, ticket_replies,
           notifications, tickets, checkins, assignments, requests,
           visits, interpreter_experience_seed, interpreter_specialties, interpreters,
           hospital_subcategories, hospitals, procedure_types;

  insert into procedure_types (id, name, name_en, subcategory_id, default_minutes, is_surgery)
  select id, name, name_en, subcategory_id, default_minutes, is_surgery
  from jsonb_populate_recordset(null::procedure_types, payload -> 'procedure_types');

  insert into hospitals (id, name, district, neighborhood, lat, lng, hospital_type, guide_url)
  select id, name, district, neighborhood, lat, lng, hospital_type, guide_url
  from jsonb_populate_recordset(null::hospitals, payload -> 'hospitals');

  insert into hospital_subcategories (hospital_id, subcategory_id)
  select hospital_id, subcategory_id
  from jsonb_populate_recordset(null::hospital_subcategories, payload -> 'hospital_subcategories');

  insert into interpreters (id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary)
  select id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary
  from jsonb_populate_recordset(null::interpreters, payload -> 'interpreters');

  insert into interpreter_specialties (interpreter_id, subcategory_id)
  select interpreter_id, subcategory_id
  from jsonb_populate_recordset(null::interpreter_specialties, payload -> 'interpreter_specialties');

  insert into interpreter_experience_seed (interpreter_id, subcategory_id, session_count)
  select interpreter_id, subcategory_id, session_count
  from jsonb_populate_recordset(null::interpreter_experience_seed, payload -> 'interpreter_experience_seed');

  insert into visits (id, interpreter_id, hospital_id, visit_count, last_visited_at)
  select id, interpreter_id, hospital_id, visit_count, last_visited_at
  from jsonb_populate_recordset(null::visits, payload -> 'visits');

  insert into requests (id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
                        patient_nationality, is_first_visit, special_tags, notes, source, status, received_at)
  select id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
         patient_nationality, is_first_visit, special_tags, notes, source, status, received_at
  from jsonb_populate_recordset(null::requests, payload -> 'requests');

  insert into assignments (id, request_id, interpreter_id, score, reasons, relaxed, status,
                           reason_code, reason_note, confirmed_at, responded_at)
  select id, request_id, interpreter_id, score, reasons, relaxed, status,
         reason_code, reason_note, confirmed_at, responded_at
  from jsonb_populate_recordset(null::assignments, payload -> 'assignments');

  insert into checkins (id, assignment_id, checked_in_at, checked_out_at, completed_by)
  select id, assignment_id, checked_in_at, checked_out_at, completed_by
  from jsonb_populate_recordset(null::checkins, payload -> 'checkins');

  insert into tickets (id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
                       handling, resolution_note, reported_at, resolved_at)
  select id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
         handling, resolution_note, reported_at, resolved_at
  from jsonb_populate_recordset(null::tickets, payload -> 'tickets');

  insert into ticket_replies (id, ticket_id, draft_id, method, sent_text, demo_at)
  select id, ticket_id, draft_id, method, sent_text, demo_at
  from jsonb_populate_recordset(null::ticket_replies, coalesce(payload -> 'ticket_replies', '[]'::jsonb));

  insert into guide_deflections (id, interpreter_id, issue_type, guide_section, demo_at)
  select id, interpreter_id, issue_type, guide_section, demo_at
  from jsonb_populate_recordset(null::guide_deflections, coalesce(payload -> 'guide_deflections', '[]'::jsonb));

  select jsonb_build_object(
    'procedure_types', (select count(*) from procedure_types),
    'hospitals',       (select count(*) from hospitals),
    'interpreters',    (select count(*) from interpreters),
    'requests',        (select count(*) from requests),
    'assignments',     (select count(*) from assignments),
    'checkins',        (select count(*) from checkins),
    'visits',          (select count(*) from visits),
    'ticket_replies',  (select count(*) from ticket_replies),
    'guide_deflections', (select count(*) from guide_deflections)
  ) into result;
  return result;
end;
$$;
