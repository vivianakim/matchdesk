-- 알림 테이블이 요청·배정을 참조하므로, 시드 함수가 알림도 함께 비우도록 다시 정의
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
