-- 데모 시계가 멈춰 있으면 같은 시각에 등록한 변경끼리 순서가 섞여요. 실제 등록 순서를 함께 남겨요
alter table policy_changes add column created_at timestamptz not null default now();
