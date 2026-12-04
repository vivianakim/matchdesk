-- 피드백 반영 3단계: 신뢰도 점수, 확정 후 취소(예비 승격), 전날 일정 확인, 등급별 숙련도 비율 설정
-- 신뢰도 점수 자체는 저장하지 않고 배정·체크인 기록으로 계산해요 (src/lib/interpreters/reliability.ts).

-- ─────────────────────────────────────────────
-- 배정: 확정 후 취소(withdrawn), 전날 확인 시각
-- ─────────────────────────────────────────────
alter table assignments drop constraint if exists assignments_status_check;
alter table assignments add constraint assignments_status_check
  check (status in ('proposed', 'accepted', 'declined', 'no_show', 'cancelled', 'applied', 'standby', 'not_selected', 'withdrawn'));
alter table assignments add column if not exists reconfirmed_at timestamptz;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'reply_sent', 'policy_notice', 'request_cancelled',
  'recruit_open', 'recruit_result', 'recruit_empty',
  'confirmed_cancel', 'reconfirm_request', 'reconfirm_missing'));

-- ─────────────────────────────────────────────
-- 설정: 가중치에 신뢰도 추가 (합 100 유지), 등급별 숙련도 비율
-- ─────────────────────────────────────────────
create or replace function default_settings_weights() returns jsonb
language sql immutable as $$
  select '{"hospitalExperience":20,"workload":20,"proficiency":15,"specialty":15,"reliability":15,"distance":10,"rating":5}'::jsonb
$$;

create or replace function default_grade_ratios() returns jsonb
language sql immutable as $$
  select '{"S":100,"A":75,"B":50,"C":25}'::jsonb
$$;

alter table app_settings add column if not exists grade_ratios jsonb not null default '{"S":100,"A":75,"B":50,"C":25}'::jsonb;
update app_settings set weights = default_settings_weights(), grade_ratios = default_grade_ratios(), updated_at = now() where id;

drop function if exists save_settings(jsonb, int[], int);
create or replace function save_settings(p_weights jsonb, p_unassigned_hours int[], p_checkin_minutes int, p_grade_ratios jsonb)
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
         grade_ratios = p_grade_ratios, updated_at = now()
   where id;
end;
$$;

-- ─────────────────────────────────────────────
-- 예비 1순위 승격 (펑크·확정 후 취소 공용). 이어받은 통역사 id, 없으면 null
-- ─────────────────────────────────────────────
create or replace function promote_standby(p_request_id uuid) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next assignments%rowtype;
  v_now  timestamptz := (select now_at from demo_state where id);
begin
  select * into v_next from assignments
   where request_id = p_request_id and status = 'standby' order by standby_rank limit 1 for update;
  if not found then
    update requests set status = 'unassigned' where id = p_request_id;
    return null;
  end if;
  -- 이어받는 순간 확정이라 전날 확인도 한 것으로 봐요
  update assignments
     set status = 'accepted', confirmed_at = v_now, responded_at = v_now, standby_rank = null, reconfirmed_at = v_now
   where id = v_next.id;
  update assignments set standby_rank = standby_rank - 1 where request_id = p_request_id and status = 'standby';
  perform notify('recruit_result', 'info', 'interpreter', p_request_id, v_next.id, v_next.interpreter_id,
                 'promoted:' || v_next.id, false, jsonb_build_object('result', 'promoted'));
  return v_next.interpreter_id;
end;
$$;

-- 펑크: 승격은 promote_standby 로
create or replace function mark_no_show(p_request_id uuid, p_reason_code text, p_note text) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a   assignments%rowtype;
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
  perform promote_standby(p_request_id);

  update notifications set read_at = now()
   where kind in ('checkin_missing', 'reconfirm_request', 'reconfirm_missing') and assignment_id = v_a.id and read_at is null;
  update tickets set status = 'resolved', handling = 'as_rule', resolved_at = v_now
   where source = 'system' and request_id = p_request_id and status <> 'resolved';
  return v_a.interpreter_id;
end;
$$;

-- ─────────────────────────────────────────────
-- 통역사가 확정 후 취소: 사유를 남기고 예비 1순위가 이어받음. 신뢰도에 반영돼요.
-- ─────────────────────────────────────────────
create or replace function withdraw_assignment(p_assignment_id uuid, p_interpreter_id uuid, p_reason_code text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a        assignments%rowtype;
  v_r        requests%rowtype;
  v_now      timestamptz := (select now_at from demo_state where id);
  v_promoted uuid;
begin
  if p_reason_code not in ('schedule_change', 'illness', 'emergency', 'other') then
    raise exception 'invalid_reason' using hint = '취소 사유를 골라 주세요';
  end if;
  if p_reason_code = 'other' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'note_required' using hint = '기타 사유를 적어 주세요';
  end if;

  select * into v_a from assignments where id = p_assignment_id and interpreter_id = p_interpreter_id for update;
  if not found or v_a.status <> 'accepted' then
    raise exception 'not_found' using hint = '확정된 배정만 취소할 수 있어요';
  end if;
  select * into v_r from requests where id = v_a.request_id for update;
  if v_r.status <> 'assigned' or v_r.starts_at <= v_now then
    raise exception 'too_late' using hint = '시작 시각이 지난 통역은 취소할 수 없어요. 운영자에게 연락해 주세요';
  end if;
  if exists (select 1 from checkins where assignment_id = v_a.id and checked_in_at is not null) then
    raise exception 'already_checked_in' using hint = '이미 체크인한 통역은 취소할 수 없어요';
  end if;

  update assignments
     set status = 'withdrawn', reason_code = p_reason_code, reason_note = nullif(trim(p_note), ''), responded_at = v_now
   where id = v_a.id;
  v_promoted := promote_standby(v_r.id);

  update notifications set read_at = now()
   where kind in ('checkin_missing', 'reconfirm_request', 'reconfirm_missing') and assignment_id = v_a.id and read_at is null;

  perform notify('confirmed_cancel', case when v_promoted is null then 'error' else 'warning' end, 'operator',
                 v_r.id, v_a.id, p_interpreter_id, 'withdrawn:' || v_a.id, false,
                 jsonb_build_object(
                   'reason_code', p_reason_code,
                   'hours', floor(extract(epoch from (v_r.starts_at - v_now)) / 3600),
                   'promoted', (select name from interpreters where id = v_promoted)));
  return v_promoted;
end;
$$;

-- ─────────────────────────────────────────────
-- 전날 일정 확인: 시작 전날 18시(한국 시간)에 확인 요청, 21시까지 확인이 없으면 운영자에게.
-- 전날 18시 이후에 확정된 배정은 확정 자체를 확인으로 봐요.
-- ─────────────────────────────────────────────
create or replace function reconfirm_assignment(p_assignment_id uuid, p_interpreter_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
begin
  update assignments set reconfirmed_at = v_now
   where id = p_assignment_id and interpreter_id = p_interpreter_id and status = 'accepted' and reconfirmed_at is null;
  if not found then
    raise exception 'not_found' using hint = '확인할 일정을 찾을 수 없어요';
  end if;
  update notifications set read_at = now()
   where kind in ('reconfirm_request', 'reconfirm_missing') and assignment_id = p_assignment_id and read_at is null;
end;
$$;

create or replace function generate_reconfirm_alerts(p_silent boolean default false) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := (select now_at from demo_state where id);
  rec     record;
  v_count int := 0;
begin
  -- 데모용: 실제 통역사 대신 약 80%는 요청을 받고 2시간 30분 안에 스스로 확인해요 (배정 id로 정해져 늘 같음)
  update assignments a
     set reconfirmed_at = x.at
    from (
      select a2.id,
             (date_trunc('day', r.starts_at at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') - interval '6 hours'
               + (get_byte(decode(md5(a2.id::text), 'hex'), 1) % 150) * interval '1 minute' as at
        from assignments a2 join requests r on r.id = a2.request_id
       where a2.status = 'accepted' and a2.reconfirmed_at is null and r.status = 'assigned'
         and get_byte(decode(md5(a2.id::text), 'hex'), 0) < 205
    ) x
   where a.id = x.id and x.at <= v_now and a.confirmed_at < x.at;

  for rec in
    select a.id, a.interpreter_id, a.confirmed_at, r.id as request_id,
           (date_trunc('day', r.starts_at at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as day_start
      from assignments a join requests r on r.id = a.request_id
     where a.status = 'accepted' and a.reconfirmed_at is null and r.status = 'assigned' and r.starts_at > v_now
  loop
    continue when rec.confirmed_at >= rec.day_start - interval '6 hours';
    if v_now >= rec.day_start - interval '6 hours' then
      perform notify('reconfirm_request', 'info', 'interpreter', rec.request_id, rec.id, rec.interpreter_id,
                     'reconfirm:' || rec.id, p_silent);
      v_count := v_count + 1;
    end if;
    if v_now >= rec.day_start - interval '3 hours' then
      perform notify('reconfirm_missing', 'warning', 'operator', rec.request_id, rec.id, rec.interpreter_id,
                     'reconfirm_missing:' || rec.id, p_silent,
                     jsonb_build_object('standby', (
                       select i.name from assignments s join interpreters i on i.id = s.interpreter_id
                        where s.request_id = rec.request_id and s.status = 'standby' order by s.standby_rank limit 1)));
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- 초기화: 설정 기본값(등급 비율 포함) + 전날 확인 상태 맞추기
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
         unassigned_hours = '{72,24,6}', checkin_minutes = 30, updated_at = now()
   where id;
  perform generate_time_alerts(true);
  perform generate_reconfirm_alerts(true);
  return counts || jsonb_build_object('demo_now', start_at);
end;
$$;

revoke all on function save_settings(jsonb, int[], int, jsonb) from public, anon, authenticated;
revoke all on function promote_standby(uuid) from public, anon, authenticated;
revoke all on function withdraw_assignment(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function reconfirm_assignment(uuid, uuid) from public, anon, authenticated;
revoke all on function generate_reconfirm_alerts(boolean) from public, anon, authenticated;
revoke all on function reset_demo(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function save_settings(jsonb, int[], int, jsonb) to service_role;
grant execute on function withdraw_assignment(uuid, uuid, text, text) to service_role;
grant execute on function reconfirm_assignment(uuid, uuid) to service_role;
grant execute on function generate_reconfirm_alerts(boolean) to service_role;
grant execute on function reset_demo(jsonb, timestamptz) to service_role;
grant execute on function mark_no_show(uuid, text, text) to service_role;
