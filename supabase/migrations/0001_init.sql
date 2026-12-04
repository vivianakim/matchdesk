-- MatchDesk 초기 테이블 (PRD 4. 데이터 구조)
-- 값의 종류는 영문 코드로 저장하고, 화면에는 사전 파일로 한국어/영어를 붙여요.

-- ─────────────────────────────────────────────
-- 시술 유형
-- ─────────────────────────────────────────────
create table procedure_types (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  department      text not null check (department in ('plastic', 'dermatology', 'dental', 'ophthalmology')),
  default_minutes int  not null check (default_minutes > 0),
  is_surgery      boolean not null default false,  -- 수술 여부
  is_long         boolean not null default false,  -- 장시간 시술 여부
  created_at      timestamptz not null default now()
);
comment on table procedure_types is '시술 유형: 기본 소요시간과 난이도(수술·장시간). 수술·장시간이면 S/A 등급만 후보';

-- ─────────────────────────────────────────────
-- 병원
-- ─────────────────────────────────────────────
create table hospitals (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  district     text not null,               -- 구 (예: 강남구)
  neighborhood text not null,               -- 동 (예: 신사동)
  lat          double precision not null,
  lng          double precision not null,
  departments  text[] not null default '{}' check (departments <@ array['plastic', 'dermatology', 'dental', 'ophthalmology']),
  guide_url    text,                        -- 병원별 현장 가이드 링크 (③ 결과물)
  importance   text not null default 'standard' check (importance in ('core', 'new', 'standard')), -- 플레이북 판단 기준(병원 중요도)
  created_at   timestamptz not null default now()
);

-- ─────────────────────────────────────────────
-- 통역사
-- ─────────────────────────────────────────────
create table interpreters (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  -- 언어 + 숙련도 등급: [{"language":"en","grade":"S"}, ...]
  languages        jsonb not null default '[]',
  -- 가능 요일·시간대: [{"weekday":1,"start":"09:00","end":"18:00"}, ...]  (weekday 0=일 ~ 6=토, 서울 시간)
  availability     jsonb not null default '[]',
  home_area        text not null,           -- 거주·활동 지역 이름 (예: 마포구)
  home_lat         double precision not null,
  home_lng         double precision not null,
  specialties      text[] not null default '{}' check (specialties <@ array['plastic', 'dermatology', 'dental', 'ophthalmology']),
  rating           numeric(2, 1) check (rating between 0 and 5),
  feedback_summary text,                    -- 현장 피드백 요약
  created_at       timestamptz not null default now(),
  constraint interpreters_languages_is_array check (jsonb_typeof(languages) = 'array'),
  constraint interpreters_availability_is_array check (jsonb_typeof(availability) = 'array')
);
comment on column interpreters.languages is '언어 코드 en/ja/zh/th, 등급 S/A/B/C';

-- ─────────────────────────────────────────────
-- 통역 요청
-- ─────────────────────────────────────────────
create table requests (
  id                  uuid primary key default gen_random_uuid(),
  hospital_id         uuid not null references hospitals (id) on delete cascade,
  procedure_type_id   uuid not null references procedure_types (id),
  starts_at           timestamptz not null,
  duration_minutes    int not null check (duration_minutes > 0), -- 시술 유형 기본값에서 시작, 운영자가 수정 가능
  language            text not null check (language in ('en', 'ja', 'zh', 'th')),
  patient_nationality text not null,        -- ISO 국가 코드 (예: US, JP, CN, TH)
  is_first_visit      boolean not null default false, -- 환자의 해당 병원 첫 방문 여부
  special_tags        text[] not null default '{}' check (special_tags <@ array['companion', 'recovery_care', 'wheelchair', 'minor']),
  notes               text,                 -- 특이사항 메모
  source              text not null check (source in ('app', 'manual')), -- 유입 경로: 앱 예약 / 수동 입력
  status              text not null default 'unassigned'
                        check (status in ('unassigned', 'assigned', 'in_progress', 'completed', 'cancelled')),
  received_at         timestamptz not null, -- 접수 시각 (데모 시계 기준)
  created_at          timestamptz not null default now()
);
create index requests_status_starts_at_idx on requests (status, starts_at);
create index requests_hospital_idx on requests (hospital_id);

-- ─────────────────────────────────────────────
-- 배정
-- ─────────────────────────────────────────────
create table assignments (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null references requests (id) on delete cascade,
  interpreter_id uuid not null references interpreters (id) on delete cascade,
  score          numeric(5, 1),             -- 매칭 점수 (100점 만점)
  reasons        text[] not null default '{}', -- 추천 이유 문장
  relaxed        text[] not null default '{}', -- 완화된 조건 (후보가 없을 때)
  -- proposed: 운영자가 확정해 통역사에게 제안됨 / accepted: 수락 / declined: 거절 / no_show: 펑크 / cancelled: 취소
  status         text not null default 'proposed'
                   check (status in ('proposed', 'accepted', 'declined', 'no_show', 'cancelled')),
  reason_code    text,                      -- 거절·펑크 사유 코드
  reason_note    text,                      -- 거절·펑크 사유 메모
  confirmed_at   timestamptz not null,      -- 운영자 배정 확정 시각 (데모 시계 기준)
  responded_at   timestamptz,               -- 통역사 수락·거절 시각
  created_at     timestamptz not null default now()
);
create index assignments_request_idx on assignments (request_id);
create index assignments_interpreter_idx on assignments (interpreter_id, status);
-- 한 요청에 살아 있는(제안됨·수락) 배정은 하나만
create unique index assignments_one_active_per_request
  on assignments (request_id) where status in ('proposed', 'accepted');

-- ─────────────────────────────────────────────
-- 병원 방문 이력 (과거 시드)
-- ─────────────────────────────────────────────
create table visits (
  id              uuid primary key default gen_random_uuid(),
  interpreter_id  uuid not null references interpreters (id) on delete cascade,
  hospital_id     uuid not null references hospitals (id) on delete cascade,
  visit_count     int not null default 0 check (visit_count >= 0),
  last_visited_at timestamptz,
  unique (interpreter_id, hospital_id)
);
comment on table visits is '과거 방문 이력 시드. 이후 방문은 완료된 체크인에서 계산 (visit_stats 뷰)';

-- ─────────────────────────────────────────────
-- 현장 기록 (체크인·체크아웃)
-- ─────────────────────────────────────────────
create table checkins (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null unique references assignments (id) on delete cascade,
  checked_in_at  timestamptz,
  checked_out_at timestamptz,
  completed_by   text check (completed_by in ('interpreter', 'operator')), -- 체크아웃을 깜빡해 운영자가 완료 처리한 경우 operator
  actual_minutes int generated always as (
    (extract(epoch from (checked_out_at - checked_in_at)) / 60)::int
  ) stored,
  created_at     timestamptz not null default now(),
  check (checked_out_at is null or checked_in_at is null or checked_out_at >= checked_in_at)
);

-- ─────────────────────────────────────────────
-- 문의·이슈
-- ─────────────────────────────────────────────
create table tickets (
  id              uuid primary key default gen_random_uuid(),
  source          text not null check (source in ('hospital', 'interpreter')),
  -- 통역사 현장 이슈 6종 + 병원 문의 3종
  type            text not null check (type in (
                    'late', 'hospital_delay', 'patient_complaint', 'procedure_change', 'terminology', 'other',
                    'schedule_change', 'interpreter_request', 'billing')),
  urgency         text not null default 'normal' check (urgency in ('normal', 'urgent')),
  memo            text,
  request_id      uuid references requests (id) on delete set null,
  hospital_id     uuid references hospitals (id) on delete set null,
  interpreter_id  uuid references interpreters (id) on delete set null,
  status          text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  applied_option  text check (applied_option in ('rule', 'business')), -- 적용한 대응안: 규정 기준 / 사업 방향
  resolution_note text,                     -- 사업 방향안을 고른 이유 등
  reported_at     timestamptz not null,     -- 접수 시각 (데모 시계 기준)
  resolved_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index tickets_status_idx on tickets (status, urgency);

-- ─────────────────────────────────────────────
-- 방문 횟수 = 시드 + 완료된 체크인 수 (PRD 4: 별도 숫자로 더해 저장하지 않음)
-- 거절·펑크·취소된 배정은 세지 않음. 완료 = 체크아웃 시각이 있음(운영자 완료 처리 포함)
-- ─────────────────────────────────────────────
create view visit_stats
with (security_invoker = true) as
with completed as (
  select a.interpreter_id, r.hospital_id, count(*)::int as n, max(c.checked_out_at) as last_at
  from checkins c
  join assignments a on a.id = c.assignment_id
  join requests r on r.id = a.request_id
  where c.checked_out_at is not null
    and a.status = 'accepted'
  group by a.interpreter_id, r.hospital_id
)
select
  coalesce(v.interpreter_id, c.interpreter_id) as interpreter_id,
  coalesce(v.hospital_id, c.hospital_id)       as hospital_id,
  coalesce(v.visit_count, 0) + coalesce(c.n, 0) as visit_count,
  greatest(v.last_visited_at, c.last_at)       as last_visited_at
from visits v
full outer join completed c
  on c.interpreter_id = v.interpreter_id and c.hospital_id = v.hospital_id;

-- ─────────────────────────────────────────────
-- 보안: 로그인 없는 데모라 브라우저(publishable key)는 읽기만 허용.
-- 쓰기는 서버에서 secret key로만 해요(RLS를 우회).
-- ─────────────────────────────────────────────
alter table procedure_types enable row level security;
alter table hospitals       enable row level security;
alter table interpreters    enable row level security;
alter table requests        enable row level security;
alter table assignments     enable row level security;
alter table visits          enable row level security;
alter table checkins        enable row level security;
alter table tickets         enable row level security;

create policy "demo read" on procedure_types for select to anon, authenticated using (true);
create policy "demo read" on hospitals       for select to anon, authenticated using (true);
create policy "demo read" on interpreters    for select to anon, authenticated using (true);
create policy "demo read" on requests        for select to anon, authenticated using (true);
create policy "demo read" on assignments     for select to anon, authenticated using (true);
create policy "demo read" on visits          for select to anon, authenticated using (true);
create policy "demo read" on checkins        for select to anon, authenticated using (true);
create policy "demo read" on tickets         for select to anon, authenticated using (true);
