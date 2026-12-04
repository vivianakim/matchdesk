-- 통역사 화면 영어 전환용 시술 영어 이름 + 통역사의 배정 수락·거절

alter table procedure_types add column name_en text;
comment on column procedure_types.name_en is '통역사 화면 영어 이름 (없으면 한국어 이름)';

-- 시드 함수가 영어 이름도 넣도록 다시 정의
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate tickets, checkins, assignments, requests,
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


-- ─────────────────────────────────────────────
-- 통역사 응답: 수락 / 거절(사유)
-- - 제안됨(proposed) 상태인 본인 배정만 응답할 수 있어요
-- - 거절하면 요청은 다시 미배정으로 (운영자가 차순위 후보로 재배정)
-- - 응답 시각은 데모 시계 기준
-- ─────────────────────────────────────────────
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
  return 'declined';
end;
$$;

revoke all on function respond_assignment(uuid, uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function respond_assignment(uuid, uuid, boolean, text, text) to service_role;
