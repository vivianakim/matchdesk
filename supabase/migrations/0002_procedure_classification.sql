-- 시술 분류 세분화 (docs/PRD.md 4-2)
-- - 병원 종류(화면 표시용)와 시술 분류(매칭용)를 분리
-- - 시술 분류: 대분류 6개 > 세부 분야 22개
-- - 통역사 전문 분야·병원 가능 시술을 세부 분야 단위로 연결
-- - 세부 분야별 경험 횟수 = 시드 + 완료된 체크인 (방문 이력과 같은 규칙)

-- ─────────────────────────────────────────────
-- 시술 대분류 / 세부 분야 (고정 코드표)
-- ─────────────────────────────────────────────
create table procedure_categories (
  id         text primary key,          -- 예: plastic_surgery
  name       text not null,             -- 한국어 이름
  name_en    text not null,             -- 통역사 화면 영어 이름
  sort_order int  not null
);

create table procedure_subcategories (
  id                 text primary key,  -- 예: petit
  category_id        text not null references procedure_categories (id),
  name               text not null,
  name_en            text not null,
  default_is_surgery boolean not null,  -- 기본 구분: 수술 / 시술
  sort_order         int not null
);

insert into procedure_categories (id, name, name_en, sort_order) values
  ('plastic_surgery', '성형 수술',      'Plastic surgery',            1),
  ('skin_aesthetic',  '피부·미용 시술', 'Skin & aesthetic treatment', 2),
  ('dental',          '치과',           'Dental',                     3),
  ('ophthalmology',   '안과',           'Ophthalmology',              4),
  ('hair',            '모발',           'Hair',                       5),
  ('other',           '기타',           'Other',                      6);

insert into procedure_subcategories (id, category_id, name, name_en, default_is_surgery, sort_order) values
  ('eye',                 'plastic_surgery', '눈',                        'Eye',                          true,   1),
  ('nose',                'plastic_surgery', '코',                        'Nose',                         true,   2),
  ('facial_contour',      'plastic_surgery', '안면윤곽·양악',             'Facial contouring & jaw',      true,   3),
  ('breast',              'plastic_surgery', '가슴',                      'Breast',                       true,   4),
  ('liposuction_graft',   'plastic_surgery', '지방흡입·지방이식(수술)',   'Liposuction & fat grafting',   true,   5),
  ('surgical_lifting',    'plastic_surgery', '리프팅(수술)',              'Surgical lifting',             true,   6),
  ('laser_pigment',       'skin_aesthetic',  '레이저·색소',               'Laser & pigmentation',         false,  7),
  ('nonsurgical_lifting', 'skin_aesthetic',  '리프팅(시술)',              'Non-surgical lifting',         false,  8),
  ('petit',               'skin_aesthetic',  '쁘띠',                      'Botox & fillers',              false,  9),
  ('acne_scar',           'skin_aesthetic',  '여드름·흉터',               'Acne & scars',                 false, 10),
  ('skin_booster',        'skin_aesthetic',  '스킨부스터·관리',           'Skin boosters & care',         false, 11),
  ('body_nonsurgical',    'skin_aesthetic',  '바디 시술(비수술)',         'Non-surgical body treatment',  false, 12),
  ('dental_aesthetic',    'dental',          '심미',                      'Cosmetic dentistry',           false, 13),
  ('orthodontics',        'dental',          '교정',                      'Orthodontics',                 false, 14),
  ('implant_prosthetic',  'dental',          '임플란트·보철',             'Implants & prosthetics',       true,  15),
  ('vision_correction',   'ophthalmology',   '시력교정',                  'Vision correction',            true,  16),
  ('lens_implant',        'ophthalmology',   '렌즈삽입',                  'Lens implant (ICL)',           true,  17),
  ('hair_transplant',     'hair',            '모발이식',                  'Hair transplant',              true,  18),
  ('hair_loss_treatment', 'hair',            '탈모 치료',                 'Hair loss treatment',          false, 19),
  ('health_checkup',      'other',           '건강검진',                  'Health checkup',               false, 20),
  ('weight_management',   'other',           '비만·체중관리',             'Weight management',            false, 21),
  ('korean_medicine',     'other',           '한방',                      'Korean medicine',              false, 22);

-- ─────────────────────────────────────────────
-- 병원: 진료 분야 삭제 → 병원 종류 (화면 표시용, 매칭에 쓰지 않음)
-- ─────────────────────────────────────────────
alter table hospitals drop column departments;
alter table hospitals add column hospital_type text not null default 'plastic'
  check (hospital_type in ('plastic', 'dermatology', 'plastic_dermatology', 'dental',
                           'ophthalmology', 'hair', 'korean_medicine', 'checkup'));
alter table hospitals alter column hospital_type drop default;
comment on column hospitals.hospital_type is '병원 종류: 화면 표시용. 매칭에는 시술 세부 분야만 사용';

-- 병원 가능 시술 (병원 1곳이 여러 세부 분야)
create table hospital_subcategories (
  hospital_id    uuid not null references hospitals (id) on delete cascade,
  subcategory_id text not null references procedure_subcategories (id),
  primary key (hospital_id, subcategory_id)
);

-- ─────────────────────────────────────────────
-- 시술 유형: 진료 분야·장시간 → 세부 분야 + 수술 여부
-- ─────────────────────────────────────────────
alter table procedure_types drop column department;
alter table procedure_types drop column is_long;
alter table procedure_types add column subcategory_id text not null references procedure_subcategories (id);
comment on column procedure_types.is_surgery is '수술 여부. 기본값은 세부 분야의 기본 구분. 수술이면 S/A 등급만 후보';

-- 수술 여부를 비워서 넣으면 세부 분야의 기본 구분을 따름
alter table procedure_types alter column is_surgery drop default;
alter table procedure_types alter column is_surgery drop not null;
create function procedure_types_default_surgery() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_surgery is null then
    select default_is_surgery into new.is_surgery
    from procedure_subcategories where id = new.subcategory_id;
  end if;
  return new;
end;
$$;
create trigger procedure_types_default_surgery
  before insert or update on procedure_types
  for each row execute function procedure_types_default_surgery();
alter table procedure_types alter column is_surgery set not null;

-- ─────────────────────────────────────────────
-- 통역사: 전문 분야 → interpreter_specialties
-- ─────────────────────────────────────────────
alter table interpreters drop column specialties;

create table interpreter_specialties (
  interpreter_id uuid not null references interpreters (id) on delete cascade,
  subcategory_id text not null references procedure_subcategories (id),
  primary key (interpreter_id, subcategory_id)
);

-- 데모용 과거 세부 분야 경험 (시드). 이후 경험은 완료된 체크인에서 계산
create table interpreter_experience_seed (
  interpreter_id  uuid not null references interpreters (id) on delete cascade,
  subcategory_id  text not null references procedure_subcategories (id),
  session_count   int not null check (session_count >= 0),
  primary key (interpreter_id, subcategory_id)
);

-- 세부 분야별 경험 횟수 = 시드 + 완료된 체크인 (거절·펑크·취소 제외)
create view experience_stats
with (security_invoker = true) as
with completed as (
  select a.interpreter_id, pt.subcategory_id, count(*)::int as n
  from checkins c
  join assignments a     on a.id = c.assignment_id
  join requests r        on r.id = a.request_id
  join procedure_types pt on pt.id = r.procedure_type_id
  where c.checked_out_at is not null
    and a.status = 'accepted'
  group by a.interpreter_id, pt.subcategory_id
)
select
  coalesce(s.interpreter_id, c.interpreter_id) as interpreter_id,
  coalesce(s.subcategory_id, c.subcategory_id) as subcategory_id,
  coalesce(s.session_count, 0) + coalesce(c.n, 0) as session_count
from interpreter_experience_seed s
full outer join completed c
  on c.interpreter_id = s.interpreter_id and c.subcategory_id = s.subcategory_id;

-- ─────────────────────────────────────────────
-- 보안: 새 테이블도 브라우저는 읽기만
-- ─────────────────────────────────────────────
alter table procedure_categories        enable row level security;
alter table procedure_subcategories     enable row level security;
alter table hospital_subcategories      enable row level security;
alter table interpreter_specialties     enable row level security;
alter table interpreter_experience_seed enable row level security;

create policy "demo read" on procedure_categories        for select to anon, authenticated using (true);
create policy "demo read" on procedure_subcategories     for select to anon, authenticated using (true);
create policy "demo read" on hospital_subcategories      for select to anon, authenticated using (true);
create policy "demo read" on interpreter_specialties     for select to anon, authenticated using (true);
create policy "demo read" on interpreter_experience_seed for select to anon, authenticated using (true);
