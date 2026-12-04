-- 문의 내역 탭의 문의·이슈 보고: 진행 중이거나 다음 통역이 없어도 일반 문의로 보낼 수 있어요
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

  if p_request_id is null then
    if not exists (select 1 from interpreters where id = p_interpreter_id) then
      raise exception 'assignment_not_found' using hint = '통역사를 찾을 수 없어요';
    end if;
  else
    -- 본인에게 배정된(살아 있는) 요청만
    select r.hospital_id into v_hospital
    from requests r join assignments a on a.request_id = r.id
    where r.id = p_request_id and a.interpreter_id = p_interpreter_id and a.status in ('proposed', 'accepted');
    if v_hospital is null then
      raise exception 'assignment_not_found' using hint = '배정을 찾을 수 없어요';
    end if;
  end if;

  insert into tickets (source, type, urgency, memo, request_id, hospital_id, interpreter_id, status, reported_at)
  values ('interpreter', p_type, p_urgency, nullif(trim(p_memo), ''), p_request_id, v_hospital, p_interpreter_id, 'open', v_now)
  returning id into v_id;

  if p_urgency = 'urgent' then
    if p_request_id is null then
      -- notify()는 요청을 기준으로 문구 재료를 모아서, 요청이 없으면 직접 넣어요
      insert into notifications (kind, severity, audience, interpreter_id, params, demo_at)
      select 'urgent_issue', 'error', 'operator', i.id,
             jsonb_build_object('interpreter', i.name, 'issue_type', p_type, 'ticket_id', v_id), v_now
      from interpreters i where i.id = p_interpreter_id;
    else
      perform notify('urgent_issue', 'error', 'operator', p_request_id, null, p_interpreter_id,
                     'urgent_issue:' || v_id, false, jsonb_build_object('issue_type', p_type, 'ticket_id', v_id));
    end if;
  end if;
  return v_id;
end;
$$;
