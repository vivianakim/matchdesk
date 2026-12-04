-- 모집 후 점수 확정 (현직자 피드백 반영)
-- 현장은 급한 요청이 많아 해당 언어 통역사 모두에게 보내고 선착순으로 배정해요. 그러면 빨리 누르는 소수에게 일이 몰려요.
-- MatchDesk는 모두에게 보내되 짧은 시간 동안 지원을 받고, 마감되면 점수(업무량 균형 포함)가 가장 높은 지원자를 확정해요.
-- 2·3위는 예비 순서로 남겨, 확정자가 빠지면 예비 1순위가 바로 넘겨받아요.
-- 점수 계산은 앱(TypeScript)에서 하고, 이 함수들은 상태만 바꿔요. 시각은 모두 데모 시계 기준.

alter table requests
  add column if not exists recruit_started_at timestamptz,
  add column if not exists recruit_closes_at timestamptz,
  add column if not exists recruit_closed_at timestamptz;

alter table assignments
  add column if not exists applied_at timestamptz,
  add column if not exists standby_rank int;

-- applied: 지원 / standby: 예비 (standby_rank 1, 2) / not_selected: 이번엔 다른 분이 확정
alter table assignments drop constraint if exists assignments_status_check;
alter table assignments add constraint assignments_status_check
  check (status in ('proposed', 'accepted', 'declined', 'no_show', 'cancelled', 'applied', 'standby', 'not_selected'));
create unique index if not exists assignments_one_application
  on assignments (request_id, interpreter_id) where status in ('applied', 'standby');

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'reply_sent', 'policy_notice', 'request_cancelled',
  'recruit_open', 'recruit_result', 'recruit_empty'));

-- 모집 시작: 마감 시각과 (데모용) 미리 정한 지원자, 알릴 통역사
create or replace function start_recruitment(p_request_id uuid, p_closes_at timestamptz, p_applicants jsonb, p_notify uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
  v_r   requests%rowtype;
  i     uuid;
begin
  select * into v_r from requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found' using hint = '요청을 찾을 수 없어요';
  end if;
  if v_r.status <> 'unassigned' then
    raise exception 'request_not_unassigned' using hint = '미배정 요청만 모집할 수 있어요';
  end if;
  if v_r.recruit_closes_at is not null and v_r.recruit_closed_at is null then
    raise exception 'already_recruiting' using hint = '이미 모집 중이에요';
  end if;

  -- 지난 모집의 지원 기록은 정리 (다시 모집)
  update assignments set status = 'not_selected' where request_id = p_request_id and status in ('applied', 'standby');

  update requests set recruit_started_at = v_now, recruit_closes_at = p_closes_at, recruit_closed_at = null where id = p_request_id;

  insert into assignments (request_id, interpreter_id, status, confirmed_at, applied_at)
  select p_request_id, (x ->> 'interpreter_id')::uuid, 'applied', (x ->> 'applied_at')::timestamptz, (x ->> 'applied_at')::timestamptz
  from jsonb_array_elements(coalesce(p_applicants, '[]'::jsonb)) x
  on conflict do nothing;

  foreach i in array coalesce(p_notify, '{}') loop
    perform notify('recruit_open', 'info', 'interpreter', p_request_id, null, i,
                   'recruit_open:' || p_request_id || ':' || i || ':' || extract(epoch from v_now)::bigint, false,
                   jsonb_build_object('closes_at', p_closes_at));
  end loop;
end;
$$;

-- 통역사 지원 / 지원 취소 (모집 중에만)
create or replace function apply_recruitment(p_request_id uuid, p_interpreter_id uuid, p_withdraw boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
  v_r   requests%rowtype;
begin
  select * into v_r from requests where id = p_request_id for update;
  if not found or v_r.recruit_closes_at is null or v_r.recruit_closed_at is not null or v_r.status <> 'unassigned' then
    raise exception 'not_recruiting' using hint = '모집이 끝났거나 모집 중인 요청이 아니에요';
  end if;
  if p_withdraw then
    update assignments set status = 'cancelled' where request_id = p_request_id and interpreter_id = p_interpreter_id and status = 'applied';
    return;
  end if;
  if exists (select 1 from assignments where request_id = p_request_id and interpreter_id = p_interpreter_id and status in ('declined', 'no_show')) then
    raise exception 'excluded' using hint = '이 요청에는 지원할 수 없어요';
  end if;
  insert into assignments (request_id, interpreter_id, status, confirmed_at, applied_at)
  values (p_request_id, p_interpreter_id, 'applied', v_now, v_now)
  on conflict do nothing;
end;
$$;

-- 마감: 앱이 점수로 정한 확정자와 예비 순서를 기록. p_winner 가 없으면 지원자 없음
create or replace function finalize_recruitment(
  p_request_id uuid, p_winner uuid, p_score numeric, p_reasons text[], p_standby uuid[]
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
  v_r   requests%rowtype;
  v_w   assignments%rowtype;
  rec   record;
  k     int := 0;
begin
  select * into v_r from requests where id = p_request_id for update;
  if not found or v_r.recruit_closes_at is null or v_r.recruit_closed_at is not null then
    raise exception 'not_recruiting' using hint = '모집 중인 요청이 아니에요';
  end if;
  update requests set recruit_closed_at = v_now where id = p_request_id;

  if p_winner is null then
    update assignments set status = 'not_selected' where request_id = p_request_id and status = 'applied';
    perform notify('recruit_empty', 'warning', 'operator', p_request_id, null, null,
                   'recruit_empty:' || p_request_id || ':' || extract(epoch from v_now)::bigint);
    return;
  end if;

  if v_r.status <> 'unassigned' then
    raise exception 'request_not_unassigned' using hint = '이미 배정된 요청이에요';
  end if;
  select * into v_w from assignments where request_id = p_request_id and interpreter_id = p_winner and status = 'applied' for update;
  if not found then
    raise exception 'winner_not_applied' using hint = '지원한 통역사만 확정할 수 있어요';
  end if;

  update assignments
     set status = 'accepted', score = p_score, reasons = coalesce(p_reasons, '{}'), confirmed_at = v_now, responded_at = v_now
   where id = v_w.id;
  update requests set status = 'assigned' where id = p_request_id;

  for k in 1 .. coalesce(array_length(p_standby, 1), 0) loop
    update assignments set status = 'standby', standby_rank = k
     where request_id = p_request_id and interpreter_id = p_standby[k] and status = 'applied';
  end loop;
  update assignments set status = 'not_selected' where request_id = p_request_id and status = 'applied';

  -- 결과 알림: 확정 / 예비 / 미선정
  perform notify('recruit_result', 'info', 'interpreter', p_request_id, v_w.id, p_winner,
                 'result:' || v_w.id, false, jsonb_build_object('result', 'confirmed'));
  for rec in select id, interpreter_id, status, standby_rank from assignments
              where request_id = p_request_id and status in ('standby', 'not_selected') and applied_at >= v_r.recruit_started_at loop
    perform notify('recruit_result', 'info', 'interpreter', p_request_id, rec.id, rec.interpreter_id,
                   'result:' || rec.id, false,
                   jsonb_build_object('result', rec.status, 'rank', rec.standby_rank));
  end loop;
  perform notify('assignment_accepted', 'info', 'operator', p_request_id, v_w.id, p_winner, 'accepted:' || v_w.id);
end;
$$;

-- 통역사 펑크: 예비 1순위가 있으면 바로 넘겨받음
create or replace function mark_no_show(p_request_id uuid, p_reason_code text, p_note text) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a   assignments%rowtype;
  v_next assignments%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
begin
  if p_reason_code not in ('emergency', 'illness', 'no_contact', 'other') then
    raise exception 'invalid_reason' using hint = '펑크 사유를 골라 주세요';
  end if;
  if p_reason_code = 'other' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'reason_note_required' using hint = '기타 사유를 적어 주세요';
  end if;

  perform 1 from requests where id = p_request_id and status = 'assigned' for update;
  if not found then
    raise exception 'request_not_assigned' using hint = '배정완료 상태의 요청만 펑크 처리할 수 있어요';
  end if;
  select * into v_a from assignments where request_id = p_request_id and status = 'accepted' for update;
  if not found then
    raise exception 'no_accepted_assignment' using hint = '통역사가 수락한 배정만 펑크 처리할 수 있어요';
  end if;
  if exists (select 1 from checkins where assignment_id = v_a.id and checked_in_at is not null) then
    raise exception 'already_checked_in' using hint = '이미 체크인한 통역은 펑크 처리할 수 없어요';
  end if;

  update assignments
     set status = 'no_show', reason_code = p_reason_code, reason_note = nullif(trim(p_note), ''), responded_at = v_now
   where id = v_a.id;
  -- 예비 1순위가 있으면 바로 넘겨받아 확정, 없으면 미배정으로
  select * into v_next from assignments where request_id = p_request_id and status = 'standby' order by standby_rank limit 1 for update;
  if found then
    update assignments set status = 'accepted', confirmed_at = v_now, responded_at = v_now, standby_rank = null where id = v_next.id;
    update assignments set standby_rank = standby_rank - 1 where request_id = p_request_id and status = 'standby';
    perform notify('recruit_result', 'info', 'interpreter', p_request_id, v_next.id, v_next.interpreter_id,
                   'promoted:' || v_next.id, false, jsonb_build_object('result', 'promoted'));
  else
    update requests set status = 'unassigned' where id = p_request_id;
  end if;

  -- 이 통역사의 체크인 누락 알림과 자동 이슈는 펑크로 정리됨
  update notifications set read_at = now()
   where kind = 'checkin_missing' and assignment_id = v_a.id and read_at is null;
  update tickets set status = 'resolved', handling = 'as_rule', resolved_at = v_now
   where source = 'system' and request_id = p_request_id and status <> 'resolved';
  return v_a.interpreter_id;
end;
$$;

-- 시드: 모집·예비 기록까지 넣기
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate policy_acks, policy_changes, improvement_actions, doc_edits, guide_deflections, ticket_replies,
           notifications, tickets, checkins, assignments, requests,
           visits, interpreter_experience_seed, interpreter_specialties, interpreters,
           hospital_subcategories, hospitals, procedure_types;

  insert into procedure_types (id, name, name_en, subcategory_id, default_minutes, is_surgery)
  select id, name, name_en, subcategory_id, default_minutes, is_surgery
  from jsonb_populate_recordset(null::procedure_types, payload -> 'procedure_types');

  insert into hospitals (id, name, district, neighborhood, lat, lng, hospital_type, guide_url, phone)
  select id, name, district, neighborhood, lat, lng, hospital_type, guide_url, phone
  from jsonb_populate_recordset(null::hospitals, payload -> 'hospitals');

  insert into hospital_subcategories (hospital_id, subcategory_id)
  select hospital_id, subcategory_id
  from jsonb_populate_recordset(null::hospital_subcategories, payload -> 'hospital_subcategories');

  insert into interpreters (id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary, phone)
  select id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary, phone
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
                        patient_nationality, is_first_visit, special_tags, notes, source, status, received_at,
                        recruit_started_at, recruit_closes_at, recruit_closed_at)
  select id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
         patient_nationality, is_first_visit, special_tags, notes, source, status, received_at,
         recruit_started_at, recruit_closes_at, recruit_closed_at
  from jsonb_populate_recordset(null::requests, payload -> 'requests');

  insert into assignments (id, request_id, interpreter_id, score, reasons, relaxed, status,
                           reason_code, reason_note, confirmed_at, responded_at, applied_at, standby_rank)
  select id, request_id, interpreter_id, score, reasons, relaxed, status,
         reason_code, reason_note, confirmed_at, responded_at, applied_at, standby_rank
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

  insert into doc_edits (doc, key, title, body, issue_types, updated_at)
  select doc, key, title, body, issue_types, updated_at
  from jsonb_populate_recordset(null::doc_edits, coalesce(payload -> 'doc_edits', '[]'::jsonb));

  insert into policy_changes (id, source, ticket_type, reason, summary, effective_at, notify, audience_kind, audience_value, items, registered_at, renotified_at)
  select id, source, ticket_type, reason, summary, effective_at, notify, audience_kind, audience_value, items, registered_at, renotified_at
  from jsonb_populate_recordset(null::policy_changes, coalesce(payload -> 'policy_changes', '[]'::jsonb));

  insert into policy_acks (change_id, interpreter_id, acked_at)
  select change_id, interpreter_id, acked_at
  from jsonb_populate_recordset(null::policy_acks, coalesce(payload -> 'policy_acks', '[]'::jsonb));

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

revoke all on function start_recruitment(uuid, timestamptz, jsonb, uuid[]) from public, anon, authenticated;
revoke all on function apply_recruitment(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function finalize_recruitment(uuid, uuid, numeric, text[], uuid[]) from public, anon, authenticated;
grant execute on function start_recruitment(uuid, timestamptz, jsonb, uuid[]) to service_role;
grant execute on function apply_recruitment(uuid, uuid, boolean) to service_role;
grant execute on function finalize_recruitment(uuid, uuid, numeric, text[], uuid[]) to service_role;
grant execute on function mark_no_show(uuid, text, text) to service_role;
