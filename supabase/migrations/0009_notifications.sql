-- 상황 알림 (시스템이 먼저 알려주는 일)
-- - 종 아이콘 목록에 남고(읽음/안 읽음), 새로 생기면 화면에 카드(운영자)·배너(통역사)로 떠요.
-- - 문구는 앱에서 kind + params 로 만들어요(통역사 화면 한국어/영어, 텔레그램 공용).
-- - 시각(demo_at)은 데모 시계 기준.

create table notifications (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in (
                     'assignment_proposed',              -- 통역사에게: 새 배정 요청
                     'assignment_accepted',              -- 운영자에게: 통역사 수락 (정보)
                     'assignment_declined',              -- 운영자에게: 통역사 거절 (경고)
                     'unassigned_72', 'unassigned_24', 'unassigned_6',  -- 미배정 지속 (경고/오류/오류)
                     'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue')),
  severity         text not null check (severity in ('info', 'warning', 'error')),
  audience         text not null check (audience in ('operator', 'interpreter')),
  request_id       uuid references requests (id) on delete cascade,
  assignment_id    uuid references assignments (id) on delete cascade,
  interpreter_id   uuid references interpreters (id) on delete cascade,
  params           jsonb not null default '{}',   -- 문구 재료: hospital, procedure, procedure_en, interpreter, starts_at
  dedupe_key       text unique,                   -- 같은 알림을 두 번 만들지 않기 (예: unassigned_24:<요청>)
  demo_at          timestamptz not null,          -- 데모 시계 기준 발생 시각
  read_at          timestamptz,
  telegram_sent_at timestamptz,                   -- 3일차: 경고·오류 텔레그램 발송
  created_at       timestamptz not null default now()
);
create index notifications_audience_idx on notifications (audience, created_at desc);

alter table notifications enable row level security;
create policy "demo read" on notifications for select to anon, authenticated using (true);
alter publication supabase_realtime add table notifications;

-- ─────────────────────────────────────────────
-- 알림 만들기 도우미: 요청·통역사 정보로 문구 재료를 채움
-- ─────────────────────────────────────────────
create or replace function notify(
  p_kind text, p_severity text, p_audience text,
  p_request_id uuid, p_assignment_id uuid, p_interpreter_id uuid,
  p_dedupe_key text, p_silent boolean default false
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
         ),
         p_dedupe_key, v_now, case when p_silent then now() end
  from requests r
  join hospitals h on h.id = r.hospital_id
  join procedure_types pt on pt.id = r.procedure_type_id
  where r.id = p_request_id
  on conflict (dedupe_key) do nothing;
end;
$$;

-- ─────────────────────────────────────────────
-- 미배정 지속 알림: 시술 72·24·6시간 전까지 미배정 (단계별 한 번씩)
-- 빨리감기·초기화 때 호출. p_silent = true 면 이미 읽은 상태로 (화면에 안 띄움)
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
  return v_count;
end;
$$;

-- ─────────────────────────────────────────────
-- 기존 함수에 알림 추가
-- ─────────────────────────────────────────────

-- 빨리감기: 시계를 옮긴 뒤 미배정 지속 알림 확인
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
  perform generate_time_alerts(false);
  return result;
end;
$$;

-- 초기화: 알림도 비우고, 시작 시점에 이미 해당되는 미배정 알림은 읽은 상태로만 남김
create or replace function reset_demo(payload jsonb, start_at timestamptz) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  counts jsonb;
begin
  truncate notifications;
  counts := seed_demo(payload);
  update demo_state set now_at = start_at, updated_at = now() where id;
  perform generate_time_alerts(true);
  return counts || jsonb_build_object('demo_now', start_at);
end;
$$;

-- 배정 확정: 통역사에게 "새 배정 요청"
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
  perform notify('assignment_proposed', 'info', 'interpreter', p_request_id, v_id, p_interpreter_id, 'proposed:' || v_id);
  return v_id;
end;
$$;

-- 통역사 응답: 운영자에게 수락(정보) / 거절(경고)
create or replace function respond_assignment(
  p_assignment_id  uuid,
  p_interpreter_id uuid,
  p_accept         boolean,
  p_reason_code    text,
  p_reason_note    text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment assignments%rowtype;
  v_now        timestamptz := (select now_at from demo_state where id);
begin
  select * into v_assignment from assignments where id = p_assignment_id for update;
  if not found or v_assignment.interpreter_id <> p_interpreter_id then
    raise exception 'assignment_not_found' using hint = '배정을 찾을 수 없어요';
  end if;
  if v_assignment.status <> 'proposed' then
    raise exception 'assignment_already_answered' using hint = '이미 응답한 배정이에요';
  end if;

  if p_accept then
    update assignments set status = 'accepted', responded_at = v_now where id = p_assignment_id;
    perform notify('assignment_accepted', 'info', 'operator', v_assignment.request_id, p_assignment_id, p_interpreter_id,
                   'accepted:' || p_assignment_id);
    return 'accepted';
  end if;

  if p_reason_code is null or p_reason_code not in ('schedule_conflict', 'personal', 'distance', 'short_notice', 'other') then
    raise exception 'invalid_reason' using hint = '거절 사유를 골라 주세요';
  end if;
  if p_reason_code = 'other' and length(trim(coalesce(p_reason_note, ''))) = 0 then
    raise exception 'reason_note_required' using hint = '기타 사유를 적어 주세요';
  end if;

  update assignments
     set status = 'declined', responded_at = v_now, reason_code = p_reason_code, reason_note = nullif(trim(p_reason_note), '')
   where id = p_assignment_id;
  update requests set status = 'unassigned' where id = v_assignment.request_id and status = 'assigned';
  perform notify('assignment_declined', 'warning', 'operator', v_assignment.request_id, p_assignment_id, p_interpreter_id,
                 'declined:' || p_assignment_id);
  return 'declined';
end;
$$;

-- 읽음 처리 (서버에서만)
create or replace function mark_notifications_read(p_ids uuid[], p_audience text, p_interpreter_id uuid default null) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update notifications set read_at = now()
   where read_at is null
     and audience = p_audience
     and (p_interpreter_id is null or interpreter_id = p_interpreter_id)
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function notify(text, text, text, uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function generate_time_alerts(boolean) from public, anon, authenticated;
revoke all on function mark_notifications_read(uuid[], text, uuid) from public, anon, authenticated;
grant execute on function mark_notifications_read(uuid[], text, uuid) to service_role;
