-- 칸반·통역사 화면이 다른 사람의 변경(배정, 수락, 체크인, 이슈)을 바로 보도록 실시간 구독 대상에 추가
alter publication supabase_realtime add table requests, assignments, checkins, tickets;
