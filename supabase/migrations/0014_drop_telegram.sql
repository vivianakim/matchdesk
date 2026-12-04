-- 텔레그램 알림을 하지 않기로 해서 발송 기록 칸 삭제
alter table notifications drop column telegram_sent_at;
