-- 운영자 배정 확정: 배정(제안됨) 생성 + 요청 상태 '배정완료'를 한 트랜잭션으로.
-- 확정 시각은 실제 시계가 아니라 데모 시계 기준.
-- 동시에 두 사람이 같은 요청을 배정하면 먼저 한 쪽만 성공해요(행 잠금 + 유일 인덱스).

create or replace function assign_request(
  p_request_id     uuid,
  p_interpreter_id uuid,
  p_score          numeric,
  p_reasons        text[],
  p_relaxed        text[]
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_id     uuid;
begin
  select status into v_status from requests where id = p_request_id for update;
  if v_status is null then
    raise exception 'request_not_found' using hint = '요청을 찾을 수 없어요';
  end if;
  if v_status <> 'unassigned' then
    raise exception 'request_not_unassigned' using hint = '이미 배정됐거나 진행 중인 요청이에요';
  end if;
  if exists (
    select 1 from assignments
    where request_id = p_request_id and interpreter_id = p_interpreter_id and status in ('declined', 'no_show')
  ) then
    raise exception 'interpreter_declined' using hint = '이 요청을 거절한 통역사예요';
  end if;

  insert into assignments (request_id, interpreter_id, score, reasons, relaxed, status, confirmed_at)
  values (p_request_id, p_interpreter_id, p_score, coalesce(p_reasons, '{}'), coalesce(p_relaxed, '{}'), 'proposed',
          (select now_at from demo_state where id))
  returning id into v_id;

  update requests set status = 'assigned' where id = p_request_id;
  return v_id;
end;
$$;

revoke all on function assign_request(uuid, uuid, numeric, text[], text[]) from public, anon, authenticated;
grant execute on function assign_request(uuid, uuid, numeric, text[], text[]) to service_role;
