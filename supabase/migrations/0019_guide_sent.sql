-- 운영자가 문의에 맞는 가이드북 구역을 통역사에게 보내기
alter table tickets
  add column guide_section text,
  add column guide_sent_at timestamptz;
comment on column tickets.guide_section is '운영자가 통역사에게 보낸 가이드북 구역';

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'assignment_proposed', 'assignment_accepted', 'assignment_declined',
  'unassigned_72', 'unassigned_24', 'unassigned_6',
  'new_request', 'checked_in', 'checked_out', 'checkin_missing', 'urgent_issue',
  'guide_sent'));

create or replace function send_guide_section(p_ticket_id uuid, p_section text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t tickets%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
begin
  select * into v_t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'ticket_not_found' using hint = '이슈를 찾을 수 없어요';
  end if;
  if v_t.interpreter_id is null then
    raise exception 'no_interpreter' using hint = '통역사가 보낸 이슈에만 보낼 수 있어요';
  end if;
  if v_t.status = 'resolved' then
    raise exception 'ticket_already_resolved' using hint = '이미 처리한 이슈예요';
  end if;

  update tickets
     set guide_section = p_section,
         guide_sent_at = v_now,
         status = case when status = 'open' then 'in_progress' else status end
   where id = p_ticket_id;

  -- 통역사가 놓치지 않도록 닫을 때까지 남는 알림으로 보내요
  insert into notifications (kind, severity, audience, request_id, interpreter_id, params, demo_at)
  values ('guide_sent', 'warning', 'interpreter', v_t.request_id, v_t.interpreter_id,
          jsonb_build_object('section', p_section, 'ticket_id', p_ticket_id), v_now);
end;
$$;

revoke all on function send_guide_section(uuid, text) from public, anon, authenticated;
grant execute on function send_guide_section(uuid, text) to service_role;
