-- 운영자 요청 작업: 요청 생성(앱 예약 가상 / 수동 입력), 펑크 처리, 소요시간 수정
-- 모든 시각은 데모 시계 기준.

-- ─────────────────────────────────────────────
-- 요청 생성. 앱 예약이면 운영자에게 "새 요청" 정보 알림
-- ─────────────────────────────────────────────
create or replace function create_request(
  p_hospital_id uuid,
  p_procedure_type_id uuid,
  p_starts_at timestamptz,
  p_duration_minutes int,
  p_language text,
  p_patient_nationality text,
  p_is_first_visit boolean,
  p_special_tags text[],
  p_notes text,
  p_source text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := (select now_at from demo_state where id);
  v_id  uuid;
begin
  if p_source not in ('app', 'manual') then
    raise exception 'invalid_source' using hint = '유입 경로를 확인해 주세요';
  end if;
  if p_starts_at <= v_now then
    raise exception 'starts_in_past' using hint = '시작 시각은 데모 시각보다 뒤여야 해요';
  end if;
  if p_duration_minutes is null or p_duration_minutes < 10 or p_duration_minutes > 720 then
    raise exception 'invalid_duration' using hint = '소요시간은 10~720분으로 적어 주세요';
  end if;
  if p_language not in ('en', 'ja', 'zh', 'th') then
    raise exception 'invalid_language' using hint = '언어를 골라 주세요';
  end if;
  if p_patient_nationality !~ '^[A-Z]{2}$' then
    raise exception 'invalid_nationality' using hint = '환자 국적은 영문 두 글자로 적어 주세요 (예: JP)';
  end if;
  -- 그 병원이 하는 시술만
  if not exists (
    select 1 from procedure_types pt
    join hospital_subcategories hs on hs.subcategory_id = pt.subcategory_id
    where pt.id = p_procedure_type_id and hs.hospital_id = p_hospital_id
  ) then
    raise exception 'procedure_not_offered' using hint = '이 병원에서 하지 않는 시술이에요';
  end if;

  insert into requests (hospital_id, procedure_type_id, starts_at, duration_minutes, language, patient_nationality,
                        is_first_visit, special_tags, notes, source, status, received_at)
  values (p_hospital_id, p_procedure_type_id, p_starts_at, p_duration_minutes, p_language, p_patient_nationality,
          coalesce(p_is_first_visit, false), coalesce(p_special_tags, '{}'), nullif(trim(p_notes), ''), p_source, 'unassigned', v_now)
  returning id into v_id;

  if p_source = 'app' then
    perform notify('new_request', 'info', 'operator', v_id, null, null, 'new_request:' || v_id, false,
                   jsonb_build_object('language', p_language));
  end if;
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────
-- 펑크 처리: 수락한 통역사가 오지 못함 (체크인 전만)
-- 요청은 미배정으로, 이 통역사는 다시 추천하지 않음. 방문·경험에는 반영되지 않음
-- ─────────────────────────────────────────────
create or replace function mark_no_show(p_request_id uuid, p_reason_code text, p_note text) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a   assignments%rowtype;
  v_now timestamptz := (select now_at from demo_state where id);
begin
  if p_reason_code not in ('emergency', 'illness', 'no_contact', 'other') then
    raise exception 'invalid_reason' using hint = '펑크 사유를 골라 주세요';
  end if;
  if p_reason_code = 'other' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'reason_note_required' using hint = '기타 사유를 적어 주세요';
  end if;

  perform 1 from requests where id = p_request_id and status = 'assigned' for update;
  if not found then
    raise exception 'request_not_assigned' using hint = '배정완료 상태의 요청만 펑크 처리할 수 있어요';
  end if;
  select * into v_a from assignments where request_id = p_request_id and status = 'accepted' for update;
  if not found then
    raise exception 'no_accepted_assignment' using hint = '통역사가 수락한 배정만 펑크 처리할 수 있어요';
  end if;
  if exists (select 1 from checkins where assignment_id = v_a.id and checked_in_at is not null) then
    raise exception 'already_checked_in' using hint = '이미 체크인한 통역은 펑크 처리할 수 없어요';
  end if;

  update assignments
     set status = 'no_show', reason_code = p_reason_code, reason_note = nullif(trim(p_note), ''), responded_at = v_now
   where id = v_a.id;
  update requests set status = 'unassigned' where id = p_request_id;

  -- 이 통역사의 체크인 누락 알림과 자동 이슈는 펑크로 정리됨
  update notifications set read_at = now()
   where kind = 'checkin_missing' and assignment_id = v_a.id and read_at is null;
  update tickets set status = 'resolved', handling = 'as_rule', resolved_at = v_now
   where source = 'system' and request_id = p_request_id and status <> 'resolved';
  return v_a.interpreter_id;
end;
$$;

-- ─────────────────────────────────────────────
-- 요청별 예상 소요시간 수정 (완료 전까지)
-- ─────────────────────────────────────────────
create or replace function update_request_duration(p_request_id uuid, p_minutes int) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_minutes is null or p_minutes < 10 or p_minutes > 720 then
    raise exception 'invalid_duration' using hint = '소요시간은 10~720분으로 적어 주세요';
  end if;
  update requests set duration_minutes = p_minutes
   where id = p_request_id and status in ('unassigned', 'assigned', 'in_progress');
  if not found then
    raise exception 'request_not_editable' using hint = '완료되지 않은 요청만 바꿀 수 있어요';
  end if;
end;
$$;

revoke all on function create_request(uuid, uuid, timestamptz, int, text, text, boolean, text[], text, text) from public, anon, authenticated;
revoke all on function mark_no_show(uuid, text, text) from public, anon, authenticated;
revoke all on function update_request_duration(uuid, int) from public, anon, authenticated;
grant execute on function create_request(uuid, uuid, timestamptz, int, text, text, boolean, text[], text, text) to service_role;
grant execute on function mark_no_show(uuid, text, text) to service_role;
grant execute on function update_request_duration(uuid, int) to service_role;
