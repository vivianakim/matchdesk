-- 데모 시계: 모든 시간 계산의 기준. 빨리감기를 누를 때만 앞으로 가요(평소엔 멈춤).
-- 행은 항상 1개. 운영자·통역사 화면이 실시간 구독으로 같은 시각을 봐요.

create table demo_state (
  id         boolean primary key default true check (id),  -- 행 1개만 허용
  now_at     timestamptz not null,
  updated_at timestamptz not null default now()
);

insert into demo_state (now_at) values ('2026-11-05 09:00:00+09');

alter table demo_state enable row level security;
create policy "demo read" on demo_state for select to anon, authenticated using (true);

-- 실시간 구독 대상에 추가
alter publication supabase_realtime add table demo_state;

-- 빨리감기: 분 단위로 앞으로 (1분 ~ 7일)
create or replace function advance_demo_clock(minutes int) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  result timestamptz;
begin
  if minutes is null or minutes < 1 or minutes > 7 * 24 * 60 then
    raise exception '빨리감기는 1분에서 7일 사이만 가능해요';
  end if;
  update demo_state
     set now_at = now_at + make_interval(mins => minutes),
         updated_at = now()
   where id
  returning now_at into result;
  return result;
end;
$$;

-- 데모 초기화: 가상 데이터를 처음 상태로 + 데모 시계를 시작 시각으로 (한 트랜잭션)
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
  return counts || jsonb_build_object('demo_now', start_at);
end;
$$;

revoke all on function advance_demo_clock(int)        from public, anon, authenticated;
revoke all on function reset_demo(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function advance_demo_clock(int)        to service_role;
grant execute on function reset_demo(jsonb, timestamptz) to service_role;
