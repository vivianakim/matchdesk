-- 문의·이슈함 (PRD 8번): 처리 함수, 시드에 문의·이슈 목업 추가, 체크인 누락 이슈 자동 생성
-- 모든 시각은 데모 시계 기준.

-- 시스템이 자동으로 만든 이슈 출처 추가
alter table tickets drop constraint tickets_source_check;
alter table tickets add constraint tickets_source_check check (source in ('hospital', 'interpreter', 'system'));

-- 시드 함수: 문의·이슈 목업도 넣도록 다시 정의
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate notifications, tickets, checkins, assignments, requests,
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
                       handling, exception_note, reported_at, resolved_at)
  select id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
         handling, exception_note, reported_at, resolved_at
  from jsonb_populate_recordset(null::tickets, payload -> 'tickets');

  select jsonb_build_object(
    'procedure_types', (select count(*) from procedure_types),
    'hospitals',       (select count(*) from hospitals),
    'interpreters',    (select count(*) from interpreters),
    'requests',        (select count(*) from requests),
    'assignments',     (select count(*) from assignments),
    'checkins',        (select count(*) from checkins),
    'visits',          (select count(*) from visits)
  ) into result;
  return result;
end;
$$;

-- 시간 알림: 체크인 누락이면 이슈도 자동 생성
create or replace function generate_time_alerts(p_silent boolean default false) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := (select now_at from demo_state where id);
  v_count int := 0;
  rec     record;
  v_ticket uuid;
begin
  for rec in
    select r.id,
           case when r.starts_at <= v_now + interval '6 hours' then 6
                when r.starts_at <= v_now + interval '24 hours' then 24
                else 72 end as level
    from requests r
    where r.status = 'unassigned'
      and r.starts_at > v_now
      and r.starts_at <= v_now + interval '72 hours'
  loop
    perform notify('unassigned_' || rec.level, case when rec.level = 72 then 'warning' else 'error' end, 'operator',
                   rec.id, null, null, 'unassigned_' || rec.level || ':' || rec.id, p_silent);
    v_count := v_count + 1;
  end loop;

  -- 체크인 누락: 수락된 배정인데 시작 30분 전이 지나도록(이미 시작했어도, 끝나기 전까지) 체크인 없음
  for rec in
    select a.id as assignment_id, a.request_id, a.interpreter_id
    from assignments a
    join requests r on r.id = a.request_id
    left join checkins c on c.assignment_id = a.id
    where a.status = 'accepted'
      and r.status = 'assigned'
      and c.checked_in_at is null
      and r.starts_at <= v_now + interval '30 minutes'
      and r.starts_at + make_interval(mins => r.duration_minutes) > v_now
  loop
    -- 처음 감지될 때만 이슈를 자동으로 만들어요 (알림의 "이슈함 열기"가 이 이슈를 엽니다)
    if not exists (select 1 from notifications where dedupe_key = 'checkin_missing:' || rec.assignment_id) then
      v_ticket := null;
      if not p_silent then
        insert into tickets (source, type, urgency, memo, request_id, hospital_id, interpreter_id, status, reported_at)
        select 'system', 'late', 'urgent', '시작 30분 전까지 체크인이 없어 자동으로 만든 이슈예요.',
               r.id, r.hospital_id, rec.interpreter_id, 'open', v_now
        from requests r where r.id = rec.request_id
        returning id into v_ticket;
      end if;
      perform notify('checkin_missing', 'error', 'operator', rec.request_id, rec.assignment_id, rec.interpreter_id,
                     'checkin_missing:' || rec.assignment_id, p_silent, jsonb_build_object('ticket_id', v_ticket));
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- 체크인(또는 운영자 완료 처리)이 되면 자동 생성된 체크인 누락 이슈는 "규정대로"로 닫음
create or replace function close_system_ticket_on_checkin() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.checked_in_at is not null then
    update tickets t
       set status = 'resolved', handling = 'as_rule', resolved_at = (select now_at from demo_state where id)
      from assignments a
     where a.id = new.assignment_id
       and t.request_id = a.request_id
       and t.source = 'system'
       and t.status <> 'resolved';
  end if;
  return new;
end;
$$;
create trigger checkins_close_system_ticket
  after insert or update of checked_in_at on checkins
  for each row execute function close_system_ticket_on_checkin();

-- 처리 시작: 처리 전 → 처리 중
create or replace function start_ticket(p_ticket_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update tickets set status = 'in_progress' where id = p_ticket_id and status = 'open';
  if not found then
    raise exception 'ticket_not_open' using hint = '이미 처리 중이거나 완료된 이슈예요';
  end if;
end;
$$;

-- 처리 완료: 규정대로 / 예외 적용(사유 필수). 의료 용어 규정은 예외 없음 (PRD 8-3)
create or replace function resolve_ticket(p_ticket_id uuid, p_handling text, p_note text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t tickets%rowtype;
begin
  select * into v_t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'ticket_not_found' using hint = '이슈를 찾을 수 없어요';
  end if;
  if v_t.status = 'resolved' then
    raise exception 'ticket_already_resolved' using hint = '이미 처리한 이슈예요';
  end if;
  if p_handling not in ('as_rule', 'exception') then
    raise exception 'invalid_handling' using hint = '처리 방식을 골라 주세요';
  end if;
  if p_handling = 'exception' and v_t.type = 'terminology' then
    raise exception 'exception_not_allowed' using hint = '이 규정은 예외 없이 지켜요';
  end if;
  if p_handling = 'exception' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'exception_note_required' using hint = '예외 사유를 적어 주세요';
  end if;

  update tickets
     set status = 'resolved',
         handling = p_handling,
         exception_note = case when p_handling = 'exception' then trim(p_note) end,
         resolved_at = (select now_at from demo_state where id)
   where id = p_ticket_id;
end;
$$;

revoke all on function start_ticket(uuid) from public, anon, authenticated;
revoke all on function resolve_ticket(uuid, text, text) from public, anon, authenticated;
revoke all on function close_system_ticket_on_checkin() from public, anon, authenticated;
grant execute on function start_ticket(uuid) to service_role;
grant execute on function resolve_ticket(uuid, text, text) to service_role;
