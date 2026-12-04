-- 반복 문의·반복 예외를 문서 개선으로 잇기: 현장 신호 → 개선 후보 → 사람이 판단 → 가이드북·매뉴얼 수정

-- "이걸로 해결됐어요" 기록: 운영자에게 가지 않은 보고
create table guide_deflections (
  id uuid primary key default gen_random_uuid(),
  interpreter_id uuid not null references interpreters (id),
  issue_type text not null,
  guide_section text not null,
  demo_at timestamptz not null
);

-- 문의에 보낸 답변 (문의 하나에 하나)
create table ticket_replies (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null unique references tickets (id) on delete cascade,
  draft_kind text check (draft_kind in ('guide', 'template')),
  draft_id text,
  method text not null check (method in ('as_is', 'edited', 'direct', 'no_draft')),
  sent_text text not null,
  demo_at timestamptz not null,
  -- 개선을 반영하면 신호 카운트에서 빠져요
  signal_cleared boolean not null default false
);

alter table tickets add column exception_cleared boolean not null default false;
comment on column tickets.exception_cleared is '개선을 반영해 개선 후보 카운트에서 뺀 예외';

-- 운영자가 고친 문서. 원본(코드)을 덮어써서 보여주고, 데모 초기화하면 사라져요
create table doc_edits (
  doc text not null check (doc in ('guide', 'manual', 'template')),
  key text not null,
  title text,
  body text not null,
  issue_types text[] not null default '{}',
  updated_at timestamptz not null,
  primary key (doc, key)
);

-- 개선 후보 처리 이력
create table improvement_actions (
  id uuid primary key default gen_random_uuid(),
  ticket_type text not null,
  target text not null check (target in ('guide', 'manual', 'both', 'none')),
  summary text not null,
  demo_at timestamptz not null
);

alter table guide_deflections enable row level security;
alter table ticket_replies enable row level security;
alter table doc_edits enable row level security;
alter table improvement_actions enable row level security;
create policy "demo read" on guide_deflections for select to anon, authenticated using (true);
create policy "demo read" on ticket_replies for select to anon, authenticated using (true);
create policy "demo read" on doc_edits for select to anon, authenticated using (true);
create policy "demo read" on improvement_actions for select to anon, authenticated using (true);
alter publication supabase_realtime add table guide_deflections, ticket_replies, doc_edits, improvement_actions;

-- 가이드북 보내기는 답변 초안으로 합쳤어요
drop function send_guide_section(uuid, text);
alter table tickets drop column guide_section, drop column guide_sent_at;
-- 규정 개정 후보는 개선 후보로 합쳤어요 (화면에서 계산)
drop view if exists rule_revision_candidates;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'guide_sent', 'reply_sent'));

create or replace function record_guide_deflection(p_interpreter_id uuid, p_issue_type text, p_section text) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_issue_type not in ('late', 'hospital_delay', 'patient_complaint', 'procedure_change', 'terminology', 'other') then
    raise exception 'invalid_issue_type' using hint = '이슈 유형을 골라 주세요';
  end if;
  insert into guide_deflections (interpreter_id, issue_type, guide_section, demo_at)
  values (p_interpreter_id, p_issue_type, p_section, (select now_at from demo_state where id));
end;
$$;

create or replace function send_ticket_reply(
  p_ticket_id uuid, p_draft_kind text, p_draft_id text, p_method text, p_text text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t tickets%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
  v_section text;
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
  if p_method in ('as_is', 'edited') and (p_draft_kind is null or p_draft_id is null) then
    raise exception 'draft_required' using hint = '초안을 찾을 수 없어요';
  end if;

  insert into ticket_replies (ticket_id, draft_kind, draft_id, method, sent_text, demo_at)
  values (p_ticket_id, p_draft_kind, p_draft_id, p_method, trim(p_text), v_now);

  update tickets
     set status = case when status = 'open' then 'in_progress' else status end
   where id = p_ticket_id;

  -- 통역사가 놓치지 않도록 닫을 때까지 남는 알림으로 보내요. 병원은 파트너 채널로 보낸다고 가정해요
  if v_t.interpreter_id is not null then
    v_section := case when p_draft_kind = 'guide' then p_draft_id end;
    insert into notifications (kind, severity, audience, request_id, interpreter_id, params, demo_at)
    values (case when v_section is null then 'reply_sent' else 'guide_sent' end, 'warning', 'interpreter',
            v_t.request_id, v_t.interpreter_id,
            jsonb_strip_nulls(jsonb_build_object('section', v_section, 'ticket_id', p_ticket_id)), v_now);
  end if;
end;
$$;

-- 개선 후보 처리: 문서 수정, 이력 남기기, 신호 카운트 0으로
create or replace function apply_improvement(p_type text, p_target text, p_summary text, p_edits jsonb) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
begin
  if p_type not in ('late', 'hospital_delay', 'patient_complaint', 'procedure_change', 'terminology', 'other',
                    'schedule_change', 'interpreter_request') then
    raise exception 'invalid_type' using hint = '이슈 유형을 찾을 수 없어요';
  end if;
  if p_target not in ('guide', 'manual', 'both', 'none') then
    raise exception 'invalid_target' using hint = '반영할 곳을 골라 주세요';
  end if;
  if length(trim(coalesce(p_summary, ''))) = 0 then
    raise exception 'summary_required' using hint = case when p_target = 'none' then '반영하지 않는 이유를 적어 주세요' else '한 줄 요약을 적어 주세요' end;
  end if;
  if p_target <> 'none' and jsonb_array_length(coalesce(p_edits, '[]'::jsonb)) = 0 then
    raise exception 'edits_required' using hint = '고친 내용을 적어 주세요';
  end if;

  insert into doc_edits (doc, key, title, body, issue_types, updated_at)
  select e.doc, e.key, e.title, e.body, coalesce(e.issue_types, '{}'), v_now
    from jsonb_to_recordset(coalesce(p_edits, '[]'::jsonb))
         as e(doc text, key text, title text, body text, issue_types text[])
  on conflict (doc, key) do update
    set title = excluded.title, body = excluded.body, issue_types = excluded.issue_types, updated_at = excluded.updated_at;

  insert into improvement_actions (ticket_type, target, summary, demo_at)
  values (p_type, p_target, trim(p_summary), v_now);

  update tickets set exception_cleared = true where type = p_type and handling = 'exception';
  update ticket_replies r set signal_cleared = true
    from tickets t where t.id = r.ticket_id and t.type = p_type;
end;
$$;

revoke all on function record_guide_deflection(uuid, text, text) from public, anon, authenticated;
grant execute on function record_guide_deflection(uuid, text, text) to service_role;
revoke all on function send_ticket_reply(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function send_ticket_reply(uuid, text, text, text, text) to service_role;
revoke all on function apply_improvement(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function apply_improvement(text, text, text, jsonb) to service_role;

-- 시드 함수: 새 테이블까지 비우고 채우기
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

  insert into ticket_replies (id, ticket_id, draft_kind, draft_id, method, sent_text, demo_at)
  select id, ticket_id, draft_kind, draft_id, method, sent_text, demo_at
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
