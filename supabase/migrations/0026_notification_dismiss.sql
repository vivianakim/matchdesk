-- 알림 지우기: 알림함에서 개별로 지울 수 있게.
-- 줄을 진짜로 지우면 미배정·체크인 누락 알림이 같은 알림이 없다고 보고 빨리감기 때 다시 만들어지므로,
-- 지운 시각만 남기고 목록에서 숨겨요. 데모 초기화(TRUNCATE)하면 모두 처음 상태로 돌아가요.
alter table notifications add column if not exists dismissed_at timestamptz;
