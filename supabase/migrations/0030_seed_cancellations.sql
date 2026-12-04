-- 시드: 병원 취소·환자 노쇼 기록(0027)과 전날 확인 시각(0029)까지 넣기 (대시보드 보전 건수)
create or replace function seed_demo(payload jsonb) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  truncate policy_acks, policy_changes, improvement_actions, doc_edits, guide_deflections, ticket_replies,
           notifications, tickets, checkins, assignments, requests,
           visits, interpreter_experience_seed, interpreter_specialties, interpreters,
           hospital_subcategories, hospitals, procedure_types;

  insert into procedure_types (id, name, name_en, subcategory_id, default_minutes, is_surgery)
  select id, name, name_en, subcategory_id, default_minutes, is_surgery
  from jsonb_populate_recordset(null::procedure_types, payload -> 'procedure_types');

  insert into hospitals (id, name, district, neighborhood, lat, lng, hospital_type, guide_url, phone)
  select id, name, district, neighborhood, lat, lng, hospital_type, guide_url, phone
  from jsonb_populate_recordset(null::hospitals, payload -> 'hospitals');

  insert into hospital_subcategories (hospital_id, subcategory_id)
  select hospital_id, subcategory_id
  from jsonb_populate_recordset(null::hospital_subcategories, payload -> 'hospital_subcategories');

  insert into interpreters (id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary, phone)
  select id, name, languages, availability, home_area, home_lat, home_lng, rating, feedback_summary, phone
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
                        patient_nationality, is_first_visit, special_tags, notes, source, status, received_at,
                        recruit_started_at, recruit_closes_at, recruit_closed_at,
                        cancel_kind, cancel_note, cancelled_at, compensation_pct, compensated_interpreter_id)
  select id, hospital_id, procedure_type_id, starts_at, duration_minutes, language,
         patient_nationality, is_first_visit, special_tags, notes, source, status, received_at,
         recruit_started_at, recruit_closes_at, recruit_closed_at,
         cancel_kind, cancel_note, cancelled_at, compensation_pct, compensated_interpreter_id
  from jsonb_populate_recordset(null::requests, payload -> 'requests');

  insert into assignments (id, request_id, interpreter_id, score, reasons, relaxed, status,
                           reason_code, reason_note, confirmed_at, responded_at, applied_at, standby_rank, reconfirmed_at)
  select id, request_id, interpreter_id, score, reasons, relaxed, status,
         reason_code, reason_note, confirmed_at, responded_at, applied_at, standby_rank, reconfirmed_at
  from jsonb_populate_recordset(null::assignments, payload -> 'assignments');

  insert into checkins (id, assignment_id, checked_in_at, checked_out_at, completed_by)
  select id, assignment_id, checked_in_at, checked_out_at, completed_by
  from jsonb_populate_recordset(null::checkins, payload -> 'checkins');

  insert into tickets (id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
                       handling, resolution_note, reported_at, resolved_at)
  select id, source, type, urgency, memo, request_id, hospital_id, interpreter_id, status,
         handling, resolution_note, reported_at, resolved_at
  from jsonb_populate_recordset(null::tickets, payload -> 'tickets');

  insert into ticket_replies (id, ticket_id, draft_id, method, sent_text, demo_at)
  select id, ticket_id, draft_id, method, sent_text, demo_at
  from jsonb_populate_recordset(null::ticket_replies, coalesce(payload -> 'ticket_replies', '[]'::jsonb));

  insert into guide_deflections (id, interpreter_id, issue_type, guide_section, demo_at)
  select id, interpreter_id, issue_type, guide_section, demo_at
  from jsonb_populate_recordset(null::guide_deflections, coalesce(payload -> 'guide_deflections', '[]'::jsonb));

  insert into doc_edits (doc, key, title, body, issue_types, updated_at)
  select doc, key, title, body, issue_types, updated_at
  from jsonb_populate_recordset(null::doc_edits, coalesce(payload -> 'doc_edits', '[]'::jsonb));

  insert into policy_changes (id, source, ticket_type, reason, summary, effective_at, notify, audience_kind, audience_value, items, registered_at, renotified_at)
  select id, source, ticket_type, reason, summary, effective_at, notify, audience_kind, audience_value, items, registered_at, renotified_at
  from jsonb_populate_recordset(null::policy_changes, coalesce(payload -> 'policy_changes', '[]'::jsonb));

  insert into policy_acks (change_id, interpreter_id, acked_at)
  select change_id, interpreter_id, acked_at
  from jsonb_populate_recordset(null::policy_acks, coalesce(payload -> 'policy_acks', '[]'::jsonb));

  select jsonb_build_object(
    'procedure_types', (select count(*) from procedure_types),
    'hospitals',       (select count(*) from hospitals),
    'interpreters',    (select count(*) from interpreters),
    'requests',        (select count(*) from requests),
    'assignments',     (select count(*) from assignments),
    'checkins',        (select count(*) from checkins),
    'visits',          (select count(*) from visits),
    'ticket_replies',  (select count(*) from ticket_replies),
    'guide_deflections', (select count(*) from guide_deflections)
  ) into result;
  return result;
end;
$$;

revoke all on function seed_demo(jsonb) from public, anon, authenticated;
grant execute on function seed_demo(jsonb) to service_role;
