-- 운영자 '완료' 처리 (PRD 4-3: 체크아웃을 깜빡해 운영자가 완료 처리한 경우도 방문으로 센다)
-- - 수락된 배정이 있고, 데모 시각이 시작 시각을 지난 요청만
-- - 체크인 기록이 없으면 시작 시각에 체크인한 것으로, 체크아웃은 (예정 종료 시각, 지금) 중 이른 쪽
-- - completed_by = 'operator' 로 남겨 통역사가 직접 마친 것과 구분

create or replace function operator_complete(p_request_id uuid) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r   requests%rowtype;
  v_a   assignments%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
  v_end timestamptz;
  v_out timestamptz;
begin
  select * into v_r from requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found' using hint = '요청을 찾을 수 없어요';
  end if;
  if v_r.status not in ('assigned', 'in_progress') then
    raise exception 'request_not_active' using hint = '배정완료·진행중 요청만 완료로 바꿀 수 있어요';
  end if;
  select * into v_a from assignments where request_id = p_request_id and status = 'accepted' for update;
  if not found then
    raise exception 'no_accepted_assignment' using hint = '통역사가 수락한 요청만 완료로 바꿀 수 있어요';
  end if;
  if v_now < v_r.starts_at then
    raise exception 'not_started' using hint = '시술 시작 전에는 완료로 바꿀 수 없어요';
  end if;

  v_end := v_r.starts_at + make_interval(mins => v_r.duration_minutes);
  v_out := least(v_end, v_now);

  insert into checkins (assignment_id, checked_in_at, checked_out_at, completed_by)
  values (v_a.id, v_r.starts_at, v_out, 'operator')
  on conflict (assignment_id) do update
     set checked_in_at  = coalesce(checkins.checked_in_at, excluded.checked_in_at),
         checked_out_at = greatest(coalesce(checkins.checked_in_at, excluded.checked_in_at), excluded.checked_out_at),
         completed_by   = 'operator';

  update requests set status = 'completed' where id = p_request_id;
  -- 남아 있는 체크인 누락 알림은 처리된 것으로
  update notifications set read_at = now()
   where kind = 'checkin_missing' and assignment_id = v_a.id and read_at is null;
  return v_out;
end;
$$;

revoke all on function operator_complete(uuid) from public, anon, authenticated;
grant execute on function operator_complete(uuid) to service_role;
