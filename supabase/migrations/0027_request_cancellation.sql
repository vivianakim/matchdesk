-- 병원 취소·환자 노쇼와 통역비 보전 (현직자 피드백 반영)
-- 통역 요청은 병원이 보내고, 병원이 비용을 책임져요.
-- - 환자 노쇼: 확정된 통역사에게 통역비 100% 보전
-- - 병원 취소: 시작일 당일 100%, 전날 50%, 그보다 전 0%
-- 금액 대신 비율로 기록해요 (단가 데이터 없음). 시각은 모두 데모 시계 기준, 날짜는 서울 기준.

alter table requests
  add column if not exists cancel_kind text check (cancel_kind in ('hospital_cancel', 'patient_no_show')),
  add column if not exists cancel_note text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists compensation_pct int check (compensation_pct in (0, 50, 100)),
  add column if not exists compensated_interpreter_id uuid references interpreters (id) on delete set null;

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'reply_sent', 'policy_notice', 'request_cancelled'));

-- 보전 비율 (앱의 compensationPct 와 같은 규칙)
create or replace function compensation_pct(p_kind text, p_starts_at timestamptz, p_now timestamptz, p_has_interpreter boolean)
returns int
language sql
immutable
as $$
  select case
    when not p_has_interpreter then 0
    when p_kind = 'patient_no_show' then 100
    when (p_starts_at at time zone 'Asia/Seoul')::date - (p_now at time zone 'Asia/Seoul')::date <= 0 then 100
    when (p_starts_at at time zone 'Asia/Seoul')::date - (p_now at time zone 'Asia/Seoul')::date = 1 then 50
    else 0
  end;
$$;

-- 병원 취소 / 환자 노쇼. 보전 비율을 돌려줘요.
create or replace function cancel_request(p_request_id uuid, p_kind text, p_note text) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r   requests%rowtype;
  v_a   assignments%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
  v_pct int;
begin
  if p_kind not in ('hospital_cancel', 'patient_no_show') then
    raise exception 'invalid_kind' using hint = '취소 종류를 골라 주세요';
  end if;
  select * into v_r from requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found' using hint = '요청을 찾을 수 없어요';
  end if;
  if p_kind = 'hospital_cancel' and v_r.status not in ('unassigned', 'assigned') then
    raise exception 'cannot_cancel' using hint = '시작 전(미배정·배정완료) 요청만 병원 취소할 수 있어요';
  end if;
  if p_kind = 'patient_no_show' and v_r.status not in ('assigned', 'in_progress') then
    raise exception 'cannot_no_show' using hint = '통역사가 확정된 요청만 환자 노쇼로 처리할 수 있어요';
  end if;
  if p_kind = 'patient_no_show' and v_now < v_r.starts_at - interval '1 hour' then
    raise exception 'too_early' using hint = '환자 노쇼는 시작 1시간 전부터 처리할 수 있어요';
  end if;

  select * into v_a from assignments where request_id = p_request_id and status = 'accepted' for update;
  v_pct := compensation_pct(p_kind, v_r.starts_at, v_now, found);

  -- 진행 중인 제안·확정은 취소로 정리
  update assignments set status = 'cancelled', responded_at = coalesce(responded_at, v_now)
   where request_id = p_request_id and status in ('proposed', 'accepted');

  update requests
     set status = 'cancelled', cancel_kind = p_kind, cancel_note = nullif(trim(p_note), ''), cancelled_at = v_now,
         compensation_pct = v_pct, compensated_interpreter_id = case when v_a.id is not null and v_pct > 0 then v_a.interpreter_id end
   where id = p_request_id;

  -- 확정된 통역사에게 알림 (보전 비율 포함)
  if v_a.id is not null then
    perform notify('request_cancelled', 'warning', 'interpreter', p_request_id, v_a.id, v_a.interpreter_id,
                   'request_cancelled:' || p_request_id, false,
                   jsonb_build_object('cancel_kind', p_kind, 'compensation_pct', v_pct));
  end if;

  -- 이 요청의 체크인 누락 알림·자동 이슈 정리
  update notifications set read_at = now()
   where request_id = p_request_id and kind in ('checkin_missing', 'unassigned_72', 'unassigned_24', 'unassigned_6') and read_at is null;
  update tickets set status = 'resolved', handling = 'as_rule', resolved_at = v_now
   where source = 'system' and request_id = p_request_id and status <> 'resolved';
  return v_pct;
end;
$$;
revoke all on function cancel_request(uuid, text, text) from public, anon, authenticated;
grant execute on function cancel_request(uuid, text, text) to service_role;
