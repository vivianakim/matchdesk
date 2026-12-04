-- 설정 (PRD 6번): 매칭 가중치, 알림 기준 시간. 행은 항상 1개. 데모 초기화하면 기본값으로.

create table app_settings (
  id                   boolean primary key default true check (id),
  weights              jsonb not null,
  -- 미배정 알림 3단계 (시간, 큰 값부터). 1단계 = 경고, 2·3단계 = 오류
  unassigned_hours     int[] not null,
  -- 시작 몇 분 전까지 체크인이 없으면 체크인 누락
  checkin_minutes      int not null,
  updated_at           timestamptz not null default now()
);

create or replace function default_settings_weights() returns jsonb
language sql immutable as $$
  select '{"hospitalExperience":25,"workload":20,"proficiency":20,"specialty":15,"distance":10,"rating":10}'::jsonb
$$;

insert into app_settings (weights, unassigned_hours, checkin_minutes)
values (default_settings_weights(), '{72,24,6}', 30);

alter table app_settings enable row level security;
create policy "demo read" on app_settings for select to anon, authenticated using (true);

-- ─────────────────────────────────────────────
-- 저장 (서버에서 한 번 더 검사)
-- ─────────────────────────────────────────────
create or replace function save_settings(p_weights jsonb, p_unassigned_hours int[], p_checkin_minutes int) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sum int;
  v_key text;
begin
  select coalesce(sum((value)::int), 0) into v_sum from jsonb_each_text(p_weights);
  if v_sum <> 100 then
    raise exception 'weights_sum' using hint = '가중치 합계가 100이어야 해요';
  end if;
  foreach v_key in array array['hospitalExperience','workload','proficiency','specialty','distance','rating'] loop
    if not (p_weights ? v_key) or (p_weights ->> v_key)::int < 0 then
      raise exception 'weights_invalid' using hint = '가중치 값을 확인해 주세요';
    end if;
  end loop;
  if array_length(p_unassigned_hours, 1) <> 3
     or p_unassigned_hours[1] <= p_unassigned_hours[2]
     or p_unassigned_hours[2] <= p_unassigned_hours[3]
     or p_unassigned_hours[3] < 1
     or p_unassigned_hours[1] > 336 then
    raise exception 'hours_invalid' using hint = '미배정 알림 시간은 큰 값부터 1~336시간으로 적어 주세요';
  end if;
  if p_checkin_minutes < 5 or p_checkin_minutes > 180 then
    raise exception 'minutes_invalid' using hint = '체크인 누락 기준은 5~180분으로 적어 주세요';
  end if;

  update app_settings
     set weights = p_weights, unassigned_hours = p_unassigned_hours, checkin_minutes = p_checkin_minutes, updated_at = now()
   where id;
end;
$$;

-- ─────────────────────────────────────────────
-- 시간 알림: 저장된 기준 사용. 알림 종류 이름(unassigned_72/24/6)은 1·2·3단계를 뜻하고,
-- 실제 시간은 params.hours 로 남겨 문구에 써요.
-- ─────────────────────────────────────────────
create or replace function generate_time_alerts(p_silent boolean default false) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now     timestamptz := (select now_at from demo_state where id);
  v_hours   int[];
  v_minutes int;
  v_count   int := 0;
  rec       record;
  v_ticket  uuid;
begin
  select unassigned_hours, checkin_minutes into v_hours, v_minutes from app_settings where id;

  for rec in
    select r.id,
           case when r.starts_at <= v_now + make_interval(hours => v_hours[3]) then 3
                when r.starts_at <= v_now + make_interval(hours => v_hours[2]) then 2
                else 1 end as stage
    from requests r
    where r.status = 'unassigned'
      and r.starts_at > v_now
      and r.starts_at <= v_now + make_interval(hours => v_hours[1])
  loop
    perform notify(
      (array['unassigned_72', 'unassigned_24', 'unassigned_6'])[rec.stage],
      case when rec.stage = 1 then 'warning' else 'error' end,
      'operator', rec.id, null, null,
      (array['unassigned_72', 'unassigned_24', 'unassigned_6'])[rec.stage] || ':' || rec.id,
      p_silent,
      jsonb_build_object('hours', v_hours[rec.stage])
    );
    v_count := v_count + 1;
  end loop;

  -- 체크인 누락: 수락된 배정인데 기준 시각이 지나도록(이미 시작했어도, 끝나기 전까지) 체크인 없음
  for rec in
    select a.id as assignment_id, a.request_id, a.interpreter_id
    from assignments a
    join requests r on r.id = a.request_id
    left join checkins c on c.assignment_id = a.id
    where a.status = 'accepted'
      and r.status = 'assigned'
      and c.checked_in_at is null
      and r.starts_at <= v_now + make_interval(mins => v_minutes)
      and r.starts_at + make_interval(mins => r.duration_minutes) > v_now
  loop
    if not exists (select 1 from notifications where dedupe_key = 'checkin_missing:' || rec.assignment_id) then
      v_ticket := null;
      if not p_silent then
        insert into tickets (source, type, urgency, memo, request_id, hospital_id, interpreter_id, status, reported_at)
        select 'system', 'late', 'urgent', '시작 ' || v_minutes || '분 전까지 체크인이 없어 자동으로 만든 이슈예요.',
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

-- 초기화: 설정도 기본값으로
create or replace function reset_demo(payload jsonb, start_at timestamptz) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  counts jsonb;
begin
  counts := seed_demo(payload);
  update demo_state set now_at = start_at, updated_at = now() where id;
  update app_settings
     set weights = default_settings_weights(), unassigned_hours = '{72,24,6}', checkin_minutes = 30, updated_at = now()
   where id;
  perform generate_time_alerts(true);
  return counts || jsonb_build_object('demo_now', start_at);
end;
$$;

revoke all on function save_settings(jsonb, int[], int) from public, anon, authenticated;
grant execute on function save_settings(jsonb, int[], int) to service_role;
