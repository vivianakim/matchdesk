-- 정책·현장 변화를 운영에 반영하기: 변경 이유 기록 → 통역사 알림 → 확인 추적 → 미확인자에게 한 번 더
-- 경로 A(정책 변경, 운영자가 직접 수정)와 경로 B(현장 데이터, 개선 후보에서 반영)를 같은 기록으로 남겨요

create table policy_changes (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('policy', 'field')),
  -- 현장 데이터(개선 후보)에서 왔으면 그 이슈 유형
  ticket_type text,
  reason text not null,
  -- 통역사에게 보여줄 한 줄
  summary text not null,
  effective_at timestamptz not null,
  notify boolean not null,
  audience_kind text check (audience_kind in ('all', 'language', 'hospital')),
  audience_value text,
  -- 바뀐 문서: [{doc, key, title, before_title, before, after}]
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  registered_at timestamptz not null,
  renotified_at timestamptz
);

-- 알림 대상 통역사별 확인 기록
create table policy_acks (
  change_id uuid not null references policy_changes (id) on delete cascade,
  interpreter_id uuid not null references interpreters (id) on delete cascade,
  acked_at timestamptz,
  primary key (change_id, interpreter_id)
);

alter table policy_changes enable row level security;
alter table policy_acks enable row level security;
create policy "demo read" on policy_changes for select to anon, authenticated using (true);
create policy "demo read" on policy_acks for select to anon, authenticated using (true);
alter publication supabase_realtime add table policy_changes, policy_acks;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'reply_sent', 'policy_notice'));

-- 공지 알림: 통역사 화면 위쪽 배너로 떠요 (닫을 때까지 남는 경고)
create function push_policy_notice(p_change_id uuid, p_interpreter_ids uuid[]) returns void
language sql
security definer
set search_path = public
as $$
  insert into notifications (kind, severity, audience, interpreter_id, params, demo_at)
  select 'policy_notice', 'warning', 'interpreter', i,
         jsonb_build_object('change_id', c.id, 'summary', c.summary),
         (select now_at from demo_state where id)
  from policy_changes c, unnest(p_interpreter_ids) as i
  where c.id = p_change_id;
$$;

create function register_doc_change(
  p_source text, p_type text, p_reason text, p_summary text, p_effective_at timestamptz,
  p_notify boolean, p_audience_kind text, p_audience_value text, p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
  v_id uuid;
  v_targets uuid[];
  v_has_guide boolean;
  v_has_manual boolean;
begin
  if p_source not in ('policy', 'field') then
    raise exception 'invalid_source' using hint = '변경 출처를 찾을 수 없어요';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'reason_required' using hint = '변경 이유를 적어 주세요';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'items_required' using hint = '바뀐 내용이 없어요';
  end if;
  if p_effective_at is null then
    raise exception 'effective_required' using hint = '시행 시각을 골라 주세요';
  end if;
  if p_notify and (p_audience_kind is null or (p_audience_kind <> 'all' and coalesce(p_audience_value, '') = '')) then
    raise exception 'audience_required' using hint = '알림 대상을 골라 주세요';
  end if;
  if p_source = 'field' and p_type is null then
    raise exception 'type_required' using hint = '이슈 유형을 찾을 수 없어요';
  end if;

  -- 저장하는 즉시 문서에 반영해요
  insert into doc_edits (doc, key, title, body, issue_types, updated_at)
  select e.doc, e.key, e.title, e.after, coalesce(e.issue_types, '{}'), v_now
    from jsonb_to_recordset(p_items) as e(doc text, key text, title text, after text, issue_types text[])
  on conflict (doc, key) do update
    set title = excluded.title, body = excluded.body, issue_types = excluded.issue_types, updated_at = excluded.updated_at;

  insert into policy_changes (source, ticket_type, reason, summary, effective_at, notify, audience_kind, audience_value, items, registered_at)
  values (p_source, p_type, trim(p_reason), coalesce(nullif(trim(p_summary), ''), trim(p_reason)), p_effective_at, p_notify,
          case when p_notify then p_audience_kind end, case when p_notify then nullif(p_audience_value, '') end,
          (select jsonb_agg(x - 'issue_types') from jsonb_array_elements(p_items) x), v_now)
  returning id into v_id;

  if p_notify then
    select array_agg(i.id) into v_targets
      from interpreters i
     where p_audience_kind = 'all'
        or (p_audience_kind = 'language' and exists (
              select 1 from jsonb_array_elements(i.languages) l where l ->> 'language' = p_audience_value))
        or (p_audience_kind = 'hospital' and (
              exists (select 1 from visits v where v.interpreter_id = i.id and v.hospital_id::text = p_audience_value)
              or exists (select 1 from assignments a join requests r on r.id = a.request_id
                          where a.interpreter_id = i.id and a.status = 'accepted' and r.hospital_id::text = p_audience_value)));
    if v_targets is not null then
      insert into policy_acks (change_id, interpreter_id) select v_id, unnest(v_targets);
      perform push_policy_notice(v_id, v_targets);
    end if;
  end if;

  -- 현장 데이터에서 왔으면 개선 후보 기록을 남기고 신호를 0으로 되돌려요
  if p_source = 'field' then
    select bool_or(x ->> 'doc' = 'guide'), bool_or(x ->> 'doc' <> 'guide')
      into v_has_guide, v_has_manual
      from jsonb_array_elements(p_items) x;
    insert into improvement_actions (ticket_type, target, summary, demo_at)
    values (p_type, case when v_has_guide and v_has_manual then 'both' when v_has_guide then 'guide' else 'manual' end,
            coalesce(nullif(trim(p_summary), ''), trim(p_reason)), v_now);
    update tickets set exception_cleared = true where type = p_type and handling = 'exception';
    update ticket_replies r set signal_cleared = true from tickets t where t.id = r.ticket_id and t.type = p_type;
  end if;

  return v_id;
end;
$$;

create function ack_policy_change(p_change_id uuid, p_interpreter_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update policy_acks set acked_at = (select now_at from demo_state where id)
   where change_id = p_change_id and interpreter_id = p_interpreter_id and acked_at is null;
  if not found then
    if exists (select 1 from policy_acks where change_id = p_change_id and interpreter_id = p_interpreter_id) then
      raise exception 'already_acked' using hint = '이미 확인했어요';
    end if;
    raise exception 'notice_not_found' using hint = '공지를 찾을 수 없어요';
  end if;
end;
$$;

-- 미확인 통역사에게만 다시 알려요. 보낸 인원을 돌려줘요
create function renotify_policy_change(p_change_id uuid) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_targets uuid[];
begin
  select array_agg(interpreter_id) into v_targets from policy_acks where change_id = p_change_id and acked_at is null;
  if v_targets is null then
    raise exception 'nothing_to_renotify' using hint = '모두 확인했어요';
  end if;
  perform push_policy_notice(p_change_id, v_targets);
  update policy_changes set renotified_at = (select now_at from demo_state where id) where id = p_change_id;
  return array_length(v_targets, 1);
end;
$$;

revoke all on function push_policy_notice(uuid, uuid[]) from public, anon, authenticated;
revoke all on function register_doc_change(text, text, text, text, timestamptz, boolean, text, text, jsonb) from public, anon, authenticated;
revoke all on function ack_policy_change(uuid, uuid) from public, anon, authenticated;
revoke all on function renotify_policy_change(uuid) from public, anon, authenticated;
grant execute on function register_doc_change(text, text, text, text, timestamptz, boolean, text, text, jsonb) to service_role;
grant execute on function ack_policy_change(uuid, uuid) to service_role;
grant execute on function renotify_policy_change(uuid) to service_role;

-- 시드 함수: 변경 기록과 고친 문서까지 넣기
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
