-- 통역 비용 부담 주체를 알 수 없어(범위 밖) 비용 문의 유형을 없앰
delete from tickets where type = 'billing';
alter table tickets drop constraint tickets_type_check;
alter table tickets add constraint tickets_type_check check (type in (
  'late', 'hospital_delay', 'patient_complaint', 'procedure_change', 'terminology', 'other',
  'schedule_change', 'interpreter_request'));
