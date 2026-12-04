-- 현장 운영: 체크인·체크아웃, 현장 이슈 보고, 체크인 누락 알림 (PRD 7번)
-- 모든 시각은 데모 시계 기준.

-- 알림 도우미에 추가 재료(지각 분, 이슈 유형 등)를 넣을 수 있게 다시 정의
drop function if exists notify(text, text, text, uuid, uuid, uuid, text, boolean);
create or replace function notify(
  p_kind text, p_severity text, p_audience text,
  p_request_id uuid, p_assignment_id uuid, p_interpreter_id uuid,
  p_dedupe_key text, p_silent boolean default false, p_extra jsonb default '{}'
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
begin
  insert into notifications (kind, severity, audience, request_id, assignment_id, interpreter_id, params, dedupe_key, demo_at, read_at)
  select p_kind, p_severity, p_audience, p_request_id, p_assignment_id, p_interpreter_id,
         jsonb_build_object(
           'hospital', h.name,
           'procedure', pt.name,
           'procedure_en', coalesce(pt.name_en, pt.name),
           'starts_at', r.starts_at,
           'interpreter', (select name from interpreters where id = p_interpreter_id)
         ) || coalesce(p_extra, '{}'),
         p_dedupe_key, v_now, case when p_silent then now() end
  from requests r
  join hospitals h on h.id = r.hospital_id
  join procedure_types pt on pt.id = r.procedure_type_id
  where r.id = p_request_id
  on conflict (dedupe_key) do nothing;
end;
$$;
revoke all on function notify(text, text, text, uuid, uuid, uuid, text, boolean, jsonb) from public, anon, authenticated;

-- ─────────────────────────────────────────────
-- 시간 알림: 미배정 72·24·6시간 + 체크인 누락(시작 30분 전까지 체크인 없음)
-- ─────────────────────────────────────────────
create or replace function generate_time_alerts(p_silent boolean default false) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := (select now_at from demo_state where id);
  v_count int := 0;
  rec     record;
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
    perform notify('checkin_missing', 'error', 'operator', rec.request_id, rec.assignment_id, rec.interpreter_id,
                   'checkin_missing:' || rec.assignment_id, p_silent);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ─────────────────────────────────────────────
-- 체크인: 시작 1시간 전 ~ 종료 시각 사이. 요청은 진행중으로, 운영자에게 도착 알림(지각이면 분 표시)
-- ─────────────────────────────────────────────
create or replace function check_in(p_assignment_id uuid, p_interpreter_id uuid) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a    assignments%rowtype;
  v_r    requests%rowtype;
  v_now  timestamptz := (select now_at from demo_state where id);
  v_late int;
begin
  select * into v_a from assignments where id = p_assignment_id for update;
  if not found or v_a.interpreter_id <> p_interpreter_id then
    raise exception 'assignment_not_found' using hint = '배정을 찾을 수 없어요';
  end if;
  if v_a.status <> 'accepted' then
    raise exception 'assignment_not_accepted' using hint = '수락한 배정만 체크인할 수 있어요';
  end if;
  select * into v_r from requests where id = v_a.request_id for update;
  if exists (select 1 from checkins where assignment_id = p_assignment_id and checked_in_at is not null) then
    raise exception 'already_checked_in' using hint = '이미 체크인했어요';
  end if;
  if v_now < v_r.starts_at - interval '1 hour' then
    raise exception 'too_early' using hint = '체크인은 시작 1시간 전부터 할 수 있어요';
  end if;
  if v_now >= v_r.starts_at + make_interval(mins => v_r.duration_minutes) then
    raise exception 'too_late' using hint = '통역 시간이 이미 끝났어요';
  end if;

  insert into checkins (assignment_id, checked_in_at)
  values (p_assignment_id, v_now)
  on conflict (assignment_id) do update set checked_in_at = excluded.checked_in_at;
  update requests set status = 'in_progress' where id = v_r.id;

  v_late := greatest(0, floor(extract(epoch from (v_now - v_r.starts_at)) / 60)::int);
  perform notify('checked_in', 'info', 'operator', v_r.id, p_assignment_id, p_interpreter_id,
                 'checked_in:' || p_assignment_id, false, jsonb_build_object('late_minutes', v_late));
  -- 체크인했으니 남아 있는 체크인 누락 알림은 읽음 처리
  update notifications set read_at = now()
   where kind = 'checkin_missing' and assignment_id = p_assignment_id and read_at is null;
  return v_now;
end;
$$;

-- ─────────────────────────────────────────────
-- 체크아웃: 요청 완료. 실제 소요시간은 checkins.actual_minutes(자동 계산)
-- 방문 횟수·세부 분야 경험은 visit_stats·experience_stats 뷰에 자동 반영
-- ─────────────────────────────────────────────
create or replace function check_out(p_assignment_id uuid, p_interpreter_id uuid) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a   assignments%rowtype;
  v_c   checkins%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
begin
  select * into v_a from assignments where id = p_assignment_id for update;
  if not found or v_a.interpreter_id <> p_interpreter_id then
    raise exception 'assignment_not_found' using hint = '배정을 찾을 수 없어요';
  end if;
  select * into v_c from checkins where assignment_id = p_assignment_id for update;
  if not found or v_c.checked_in_at is null then
    raise exception 'not_checked_in' using hint = '먼저 체크인해 주세요';
  end if;
  if v_c.checked_out_at is not null then
    raise exception 'already_checked_out' using hint = '이미 체크아웃했어요';
  end if;

  update checkins set checked_out_at = greatest(v_now, checked_in_at), completed_by = 'interpreter' where id = v_c.id;
  update requests set status = 'completed' where id = v_a.request_id;
  perform notify('checked_out', 'info', 'operator', v_a.request_id, p_assignment_id, p_interpreter_id,
                 'checked_out:' || p_assignment_id, false,
                 jsonb_build_object('actual_minutes', floor(extract(epoch from (greatest(v_now, v_c.checked_in_at) - v_c.checked_in_at)) / 60)::int));
  return v_now;
end;
$$;

-- ─────────────────────────────────────────────
-- 현장 이슈 보고 → 문의·이슈함(tickets). 긴급이면 운영자에게 오류 알림
-- ─────────────────────────────────────────────
create or replace function report_issue(
  p_interpreter_id uuid, p_request_id uuid, p_type text, p_urgency text, p_memo text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_hospital uuid;
  v_now      timestamptz := (select now_at from demo_state where id);
begin
  if p_type not in ('late', 'hospital_delay', 'patient_complaint', 'procedure_change', 'terminology', 'other') then
    raise exception 'invalid_issue_type' using hint = '이슈 유형을 골라 주세요';
  end if;
  if p_urgency not in ('normal', 'urgent') then
    raise exception 'invalid_urgency' using hint = '긴급도를 골라 주세요';
  end if;
  -- 본인에게 배정된(살아 있는) 요청만
  select r.hospital_id into v_hospital
  from requests r join assignments a on a.request_id = r.id
  where r.id = p_request_id and a.interpreter_id = p_interpreter_id and a.status in ('proposed', 'accepted');
  if v_hospital is null then
    raise exception 'assignment_not_found' using hint = '배정을 찾을 수 없어요';
  end if;

  insert into tickets (source, type, urgency, memo, request_id, hospital_id, interpreter_id, status, reported_at)
  values ('interpreter', p_type, p_urgency, nullif(trim(p_memo), ''), p_request_id, v_hospital, p_interpreter_id, 'open', v_now)
  returning id into v_id;

  if p_urgency = 'urgent' then
    perform notify('urgent_issue', 'error', 'operator', p_request_id, null, p_interpreter_id,
                   'urgent_issue:' || v_id, false, jsonb_build_object('issue_type', p_type, 'ticket_id', v_id));
  end if;
  return v_id;
end;
$$;

revoke all on function check_in(uuid, uuid) from public, anon, authenticated;
revoke all on function check_out(uuid, uuid) from public, anon, authenticated;
revoke all on function report_issue(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function check_in(uuid, uuid) to service_role;
grant execute on function check_out(uuid, uuid) to service_role;
grant execute on function report_issue(uuid, uuid, text, text, text) to service_role;
