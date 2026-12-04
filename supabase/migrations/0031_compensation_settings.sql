-- 통역비 보전 비율을 설정값으로 (기본값은 가정)
-- 원칙은 그대로: 요청한 병원이 책임지고, 시작이 가까울수록 많이 보전해요.
-- 비율만 운영자가 설정 화면에서 바꿔요. 기본값: 환자 노쇼 100, 당일 100, 전날 50, 그보다 전 0.

create or replace function default_compensation_ratios() returns jsonb
language sql immutable as $$
  select '{"noShow":100,"sameDay":100,"dayBefore":50,"earlier":0}'::jsonb
$$;

alter table app_settings add column if not exists compensation_ratios jsonb not null
  default '{"noShow":100,"sameDay":100,"dayBefore":50,"earlier":0}'::jsonb;

-- 0·50·100 만 받던 제약을 0~100 으로
alter table requests drop constraint if exists requests_compensation_pct_check;
alter table requests add constraint requests_compensation_pct_check check (compensation_pct between 0 and 100);

-- 보전 비율 (앱의 compensationPct 와 같은 규칙). 비율은 app_settings 에서 읽어요.
create or replace function compensation_pct(p_kind text, p_starts_at timestamptz, p_now timestamptz, p_has_interpreter boolean)
returns int
language sql
stable
set search_path = public
as $$
  with r as (select coalesce((select compensation_ratios from app_settings where id), default_compensation_ratios()) as v),
       d as (select (p_starts_at at time zone 'Asia/Seoul')::date - (p_now at time zone 'Asia/Seoul')::date as days)
  select case
    when not p_has_interpreter then 0
    when p_kind = 'patient_no_show' then (r.v ->> 'noShow')::int
    when d.days <= 0 then (r.v ->> 'sameDay')::int
    when d.days = 1 then (r.v ->> 'dayBefore')::int
    else (r.v ->> 'earlier')::int
  end
  from r, d;
$$;

drop function if exists save_settings(jsonb, int[], int, jsonb);
create or replace function save_settings(p_weights jsonb, p_unassigned_hours int[], p_checkin_minutes int, p_grade_ratios jsonb, p_compensation_ratios jsonb)
returns void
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
  foreach v_key in array array['hospitalExperience','workload','proficiency','specialty','reliability','distance','rating'] loop
    if not (p_weights ? v_key) or (p_weights ->> v_key)::int < 0 then
      raise exception 'weights_invalid' using hint = '가중치 값을 확인해 주세요';
    end if;
  end loop;
  foreach v_key in array array['S','A','B','C'] loop
    if not (p_grade_ratios ? v_key) or (p_grade_ratios ->> v_key)::int not between 0 and 100 then
      raise exception 'grade_invalid' using hint = '등급 비율은 0~100으로 적어 주세요';
    end if;
  end loop;
  if not ((p_grade_ratios ->> 'S')::int >= (p_grade_ratios ->> 'A')::int
      and (p_grade_ratios ->> 'A')::int >= (p_grade_ratios ->> 'B')::int
      and (p_grade_ratios ->> 'B')::int >= (p_grade_ratios ->> 'C')::int) then
    raise exception 'grade_order' using hint = '등급 비율은 S ≥ A ≥ B ≥ C 순서여야 해요';
  end if;
  foreach v_key in array array['noShow','sameDay','dayBefore','earlier'] loop
    if not (p_compensation_ratios ? v_key) or (p_compensation_ratios ->> v_key)::int not between 0 and 100 then
      raise exception 'compensation_invalid' using hint = '보전 비율은 0~100으로 적어 주세요';
    end if;
  end loop;
  if not ((p_compensation_ratios ->> 'sameDay')::int >= (p_compensation_ratios ->> 'dayBefore')::int
      and (p_compensation_ratios ->> 'dayBefore')::int >= (p_compensation_ratios ->> 'earlier')::int) then
    raise exception 'compensation_order' using hint = '보전 비율은 당일 ≥ 전날 ≥ 그보다 전 순서여야 해요';
  end if;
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
     set weights = p_weights, unassigned_hours = p_unassigned_hours, checkin_minutes = p_checkin_minutes,
         grade_ratios = p_grade_ratios, compensation_ratios = p_compensation_ratios, updated_at = now()
   where id;
end;
$$;

-- 초기화: 설정 기본값(등급·보전 비율 포함) + 전날 확인 상태 맞추기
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
     set weights = default_settings_weights(), grade_ratios = default_grade_ratios(),
         compensation_ratios = default_compensation_ratios(),
         unassigned_hours = '{72,24,6}', checkin_minutes = 30, updated_at = now()
   where id;
  perform generate_time_alerts(true);
  perform generate_reconfirm_alerts(true);
  return counts || jsonb_build_object('demo_now', start_at);
end;
$$;

revoke all on function save_settings(jsonb, int[], int, jsonb, jsonb) from public, anon, authenticated;
revoke all on function reset_demo(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function save_settings(jsonb, int[], int, jsonb, jsonb) to service_role;
grant execute on function reset_demo(jsonb, timestamptz) to service_role;
