-- 처리 코멘트: 어떻게 해결했는지 남기는 칸. 규정대로면 선택, 예외 적용이면 필수
alter table tickets rename column exception_note to resolution_note;
comment on column tickets.resolution_note is '어떻게 해결했는지. 예외 적용이면 필수';

-- 시드 함수: 바뀐 칸 이름으로 다시 정의
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate notifications, tickets, checkins, assignments, requests,
           visits, interpreter_experience_seed, interpreter_specialties, interpreters,
           hospital_subcategories, hospitals, procedure_types;

  insert into procedure_types (id, name, name_en, subcategory_id, default_minutes, is_surgery)
  select id, name, name_en, subcategory_id, default_minutes, is_surgery
  from jsonb_populate_recordset(null::procedure_types, payload -> 'procedure_types');

  insert into hospitals (id, name, district, neighborhood, lat, lng, hospital_type, guide_url)
  select id, name, district, neighborhood, lat, lng, hospital_type, guide_url
  from jsonb_populate_recordset(null::hospitals, payload -> 'hospitals');

  insert into hospital_subcategories (hospital_id, subcategory_id)
  select hospital_id, subcategory_id
  from jsonb_populate_recordset(null::hospital_subcategories, payload -> 'hospital_subcategories');

  insert into interpreters (id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary)
  select id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary
  from jsonb_populate_recordset(null::interpreters, payload -> 'interpreters');

  insert into interpreter_specialties (interpreter_id, subcategory_id)
  select interpreter_id, subcategory_id
  from jsonb_populate_recordset(null::interpreter_specialties, payload -> 'interpreter_specialties');

  insert into interpreter_experience_seed (interpreter_id, subcategory_id, session_count)
  select interpreter_id, subcategory_id, session_count
  from jsonb_populate_recordset(null::interpreter_experience_seed, payload -> 'interpreter_experience_seed');

  insert into visits (id, interpreter_id, hospital_id, visit_count, last_visited_at)
  select id, interpreter_id, hospital_id, visit_count, last_visited_at
  from jsonb_populate_recordset(null::visits, payload -> 'visits');

  insert into requests (id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
                        patient_nationality, is_first_visit, special_tags, notes, source, status, received_at)
  select id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
         patient_nationality, is_first_visit, special_tags, notes, source, status, received_at
  from jsonb_populate_recordset(null::requests, payload -> 'requests');

  insert into assignments (id, request_id, interpreter_id, score, reasons, relaxed, status,
                           reason_code, reason_note, confirmed_at, responded_at)
  select id, request_id, interpreter_id, score, reasons, relaxed, status,
         reason_code, reason_note, confirmed_at, responded_at
  from jsonb_populate_recordset(null::assignments, payload -> 'assignments');

  insert into checkins (id, assignment_id, checked_in_at, checked_out_at, completed_by)
  select id, assignment_id, checked_in_at, checked_out_at, completed_by
  from jsonb_populate_recordset(null::checkins, payload -> 'checkins');

  insert into tickets (id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
                       handling, resolution_note, reported_at, resolved_at)
  select id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
         handling, resolution_note, reported_at, resolved_at
  from jsonb_populate_recordset(null::tickets, payload -> 'tickets');

  select jsonb_build_object(
    'procedure_types', (select count(*) from procedure_types),
    'hospitals',       (select count(*) from hospitals),
    'interpreters',    (select count(*) from interpreters),
    'requests',        (select count(*) from requests),
    'assignments',     (select count(*) from assignments),
    'checkins',        (select count(*) from checkins),
    'visits',          (select count(*) from visits)
  ) into result;
  return result;
end;
$$;

create or replace function resolve_ticket(p_ticket_id uuid, p_handling text, p_note text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t tickets%rowtype;
begin
  select * into v_t from tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'ticket_not_found' using hint = '이슈를 찾을 수 없어요';
  end if;
  if v_t.status = 'resolved' then
    raise exception 'ticket_already_resolved' using hint = '이미 처리한 이슈예요';
  end if;
  if p_handling not in ('as_rule', 'exception') then
    raise exception 'invalid_handling' using hint = '처리 방식을 골라 주세요';
  end if;
  if p_handling = 'exception' and v_t.type = 'terminology' then
    raise exception 'exception_not_allowed' using hint = '이 규정은 예외 없이 지켜요';
  end if;
  if p_handling = 'exception' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'exception_note_required' using hint = '예외로 처리한 이유를 코멘트에 적어 주세요';
  end if;

  update tickets
     set status = 'resolved',
         handling = p_handling,
         resolution_note = nullif(trim(p_note), ''),
         resolved_at = (select now_at from demo_state where id)
   where id = p_ticket_id;
end;
$$;
