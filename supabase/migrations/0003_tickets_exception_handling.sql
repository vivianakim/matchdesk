-- PRD 8번 변경: 기본 규정 + 운영자 예외 판단 (docs/PRD.md 8번)
-- - 이슈 처리: "규정 기준안 / 사업 방향안" → "규정대로 / 예외 적용" + 예외 사유 메모(필수)
-- - 병원 중요도 삭제 (이슈 판단에 고정 기준을 두지 않음)

alter table hospitals drop column importance;

alter table tickets drop column applied_option;
alter table tickets rename column resolution_note to exception_note;
alter table tickets add column handling text check (handling in ('as_rule', 'exception'));

comment on column tickets.handling is '처리 방식: as_rule 규정대로 / exception 예외 적용';
comment on column tickets.exception_note is '예외 사유 메모. 예외 적용이면 필수';

-- 예외 적용이면 사유 메모가 꼭 있어야 함
alter table tickets add constraint tickets_exception_requires_note
  check (handling is distinct from 'exception' or length(trim(coalesce(exception_note, ''))) > 0);

-- 처리 완료(resolved)면 처리 방식이 정해져 있어야 함
alter table tickets add constraint tickets_resolved_requires_handling
  check (status <> 'resolved' or handling is not null);

-- 규정 개정 후보: 같은 이슈 유형에서 예외가 3회 이상 쌓인 유형 (따로 저장하지 않고 계산)
create view rule_revision_candidates
with (security_invoker = true) as
select
  type,
  count(*) filter (where handling = 'exception')::int as exception_count,
  count(*) filter (where handling is not null)::int  as handled_count
from tickets
group by type
having count(*) filter (where handling = 'exception') >= 3;
