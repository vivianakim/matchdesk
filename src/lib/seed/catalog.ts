/**
 * 가상 데이터 원본 목록. 병원·통역사는 모두 가상이에요(실제 병원·인물과 무관).
 */
import type { AvailabilitySlot, HospitalType, LanguageSkill, ProcedureSubcategoryId } from "@/lib/db/types";

// ─────────────────────────────────────────────
// 지역 좌표 (대략적인 동네 중심)
// ─────────────────────────────────────────────
export const AREAS = {
  신사동: { district: "강남구", lat: 37.5207, lng: 127.023 },
  압구정동: { district: "강남구", lat: 37.5272, lng: 127.0286 },
  논현동: { district: "강남구", lat: 37.511, lng: 127.0285 },
  청담동: { district: "강남구", lat: 37.525, lng: 127.0473 },
  역삼동: { district: "강남구", lat: 37.5007, lng: 127.0365 },
  서초동: { district: "서초구", lat: 37.492, lng: 127.011 },
  명동: { district: "중구", lat: 37.5636, lng: 126.985 },
  서교동: { district: "마포구", lat: 37.553, lng: 126.919 },
} as const;
export type AreaName = keyof typeof AREAS;

export const HOME_AREAS = {
  강남구: { lat: 37.5172, lng: 127.0473 },
  서초구: { lat: 37.4837, lng: 127.0324 },
  송파구: { lat: 37.5145, lng: 127.1059 },
  강동구: { lat: 37.5301, lng: 127.1238 },
  마포구: { lat: 37.5663, lng: 126.9019 },
  용산구: { lat: 37.5324, lng: 126.9905 },
  성동구: { lat: 37.5634, lng: 127.0369 },
  광진구: { lat: 37.5385, lng: 127.0823 },
  영등포구: { lat: 37.5264, lng: 126.8962 },
  동작구: { lat: 37.5124, lng: 126.9393 },
  관악구: { lat: 37.4784, lng: 126.9516 },
  강서구: { lat: 37.5509, lng: 126.8495 },
  금천구: { lat: 37.4569, lng: 126.8955 },
  은평구: { lat: 37.6027, lng: 126.9291 },
  노원구: { lat: 37.6542, lng: 127.0568 },
  동대문구: { lat: 37.5744, lng: 127.0396 },
  중구: { lat: 37.5641, lng: 126.9979 },
  "성남시 분당구": { lat: 37.3826, lng: 127.1189 },
} as const;
export type HomeArea = keyof typeof HOME_AREAS;

// ─────────────────────────────────────────────
// 병원 15곳: 성형외과 6, 피부과 4, 성형·피부 복합 2, 치과 1, 안과 1, 모발 1
// ─────────────────────────────────────────────
export type HospitalSeed = {
  name: string;
  type: HospitalType;
  area: AreaName;
  subcategories: ProcedureSubcategoryId[];
  /** 요청이 몰리는 정도 (상대값) */
  demand: number;
  /** 일요일 진료 여부 */
  openSunday?: boolean;
};

export const HOSPITALS: HospitalSeed[] = [
  { name: "A성형외과", type: "plastic", area: "신사동", subcategories: ["eye", "nose", "facial_contour", "petit"], demand: 14 },
  { name: "B피부과", type: "dermatology", area: "압구정동", subcategories: ["laser_pigment", "nonsurgical_lifting", "petit", "skin_booster"], demand: 11, openSunday: true },
  { name: "C성형외과", type: "plastic", area: "논현동", subcategories: ["eye", "nose", "breast", "liposuction_graft"], demand: 10 },
  { name: "D성형외과", type: "plastic", area: "신사동", subcategories: ["facial_contour", "nose", "surgical_lifting", "liposuction_graft", "petit"], demand: 10 },
  { name: "E피부과", type: "dermatology", area: "청담동", subcategories: ["nonsurgical_lifting", "skin_booster", "petit", "acne_scar", "body_nonsurgical"], demand: 9 },
  { name: "F치과", type: "dental", area: "역삼동", subcategories: ["dental_aesthetic", "orthodontics", "implant_prosthetic"], demand: 4 },
  { name: "G성형외과", type: "plastic", area: "압구정동", subcategories: ["eye", "nose", "facial_contour", "surgical_lifting", "skin_booster"], demand: 9 },
  { name: "H피부과", type: "dermatology", area: "명동", subcategories: ["laser_pigment", "skin_booster", "petit", "acne_scar"], demand: 8, openSunday: true },
  { name: "I성형피부과", type: "plastic_dermatology", area: "서초동", subcategories: ["eye", "petit", "nonsurgical_lifting", "skin_booster", "liposuction_graft", "body_nonsurgical"], demand: 7 },
  { name: "J안과", type: "ophthalmology", area: "서초동", subcategories: ["vision_correction", "lens_implant"], demand: 3 },
  { name: "K성형외과", type: "plastic", area: "청담동", subcategories: ["eye", "nose", "breast"], demand: 6 },
  { name: "L피부과", type: "dermatology", area: "서교동", subcategories: ["laser_pigment", "acne_scar", "skin_booster"], demand: 4, openSunday: true },
  { name: "M성형피부과", type: "plastic_dermatology", area: "논현동", subcategories: ["nose", "eye", "nonsurgical_lifting", "petit", "skin_booster"], demand: 6 },
  { name: "N모발이식센터", type: "hair", area: "역삼동", subcategories: ["hair_transplant", "hair_loss_treatment"], demand: 2 },
  { name: "O성형외과", type: "plastic", area: "신사동", subcategories: ["facial_contour", "eye", "nose", "liposuction_graft"], demand: 7 },
];

// ─────────────────────────────────────────────
// 시술 유형 (is_surgery 를 비우면 세부 분야 기본 구분을 따름)
// ─────────────────────────────────────────────
export type ProcedureSeed = {
  name: string;
  /** 통역사 화면 영어 이름 */
  nameEn: string;
  subcategory: ProcedureSubcategoryId;
  minutes: number;
  isSurgery?: boolean;
  /** 같은 세부 분야 안에서 고를 확률 가중치 */
  weight: number;
};

export const PROCEDURES: ProcedureSeed[] = [
  { name: "쌍꺼풀 수술", nameEn: "Double eyelid surgery", subcategory: "eye", minutes: 120, weight: 5 },
  { name: "눈매교정", nameEn: "Ptosis correction", subcategory: "eye", minutes: 150, weight: 3 },
  { name: "눈밑지방재배치", nameEn: "Under-eye fat repositioning", subcategory: "eye", minutes: 120, weight: 2 },
  { name: "코 성형", nameEn: "Rhinoplasty", subcategory: "nose", minutes: 180, weight: 5 },
  { name: "코 재수술", nameEn: "Revision rhinoplasty", subcategory: "nose", minutes: 240, weight: 2 },
  { name: "사각턱 수술", nameEn: "Square jaw reduction", subcategory: "facial_contour", minutes: 240, weight: 3 },
  { name: "광대 축소", nameEn: "Cheekbone reduction", subcategory: "facial_contour", minutes: 240, weight: 3 },
  { name: "양악 수술", nameEn: "Double jaw surgery", subcategory: "facial_contour", minutes: 360, weight: 1 },
  { name: "가슴 확대", nameEn: "Breast augmentation", subcategory: "breast", minutes: 180, weight: 1 },
  { name: "얼굴 지방흡입", nameEn: "Facial liposuction", subcategory: "liposuction_graft", minutes: 120, weight: 3 },
  { name: "복부 지방흡입", nameEn: "Abdominal liposuction", subcategory: "liposuction_graft", minutes: 180, weight: 1 },
  { name: "얼굴 지방이식", nameEn: "Facial fat grafting", subcategory: "liposuction_graft", minutes: 120, weight: 2 },
  { name: "안면거상", nameEn: "Facelift", subcategory: "surgical_lifting", minutes: 300, weight: 2 },
  { name: "이마거상", nameEn: "Forehead lift", subcategory: "surgical_lifting", minutes: 180, weight: 1 },
  { name: "기미 레이저", nameEn: "Melasma laser", subcategory: "laser_pigment", minutes: 60, weight: 2 },
  { name: "토닝", nameEn: "Laser toning", subcategory: "laser_pigment", minutes: 40, weight: 2 },
  { name: "울쎄라", nameEn: "Ulthera", subcategory: "nonsurgical_lifting", minutes: 90, weight: 4 },
  { name: "써마지", nameEn: "Thermage", subcategory: "nonsurgical_lifting", minutes: 90, weight: 3 },
  { name: "실리프팅", nameEn: "Thread lift", subcategory: "nonsurgical_lifting", minutes: 60, weight: 2 },
  { name: "보톡스", nameEn: "Botox", subcategory: "petit", minutes: 30, weight: 4 },
  { name: "필러", nameEn: "Filler", subcategory: "petit", minutes: 45, weight: 3 },
  { name: "여드름 치료", nameEn: "Acne treatment", subcategory: "acne_scar", minutes: 60, weight: 2 },
  { name: "흉터 레이저", nameEn: "Scar laser", subcategory: "acne_scar", minutes: 60, weight: 1 },
  { name: "리쥬란", nameEn: "Rejuran", subcategory: "skin_booster", minutes: 60, weight: 3 },
  { name: "물광주사", nameEn: "Skin booster injection", subcategory: "skin_booster", minutes: 45, weight: 2 },
  { name: "지방분해주사", nameEn: "Fat-dissolving injection", subcategory: "body_nonsurgical", minutes: 45, weight: 1 },
  { name: "라미네이트", nameEn: "Laminates", subcategory: "dental_aesthetic", minutes: 120, weight: 2 },
  { name: "치아 미백", nameEn: "Teeth whitening", subcategory: "dental_aesthetic", minutes: 60, weight: 1 },
  { name: "투명교정 상담", nameEn: "Clear aligner consultation", subcategory: "orthodontics", minutes: 60, weight: 1 },
  { name: "임플란트", nameEn: "Dental implant", subcategory: "implant_prosthetic", minutes: 120, weight: 1 },
  { name: "라식·라섹", nameEn: "LASIK/LASEK", subcategory: "vision_correction", minutes: 150, weight: 2 },
  { name: "스마일라식", nameEn: "SMILE LASIK", subcategory: "vision_correction", minutes: 150, weight: 2 },
  { name: "ICL 렌즈삽입", nameEn: "ICL implantation", subcategory: "lens_implant", minutes: 150, weight: 1 },
  { name: "비절개 모발이식", nameEn: "Non-incision hair transplant", subcategory: "hair_transplant", minutes: 360, weight: 1 },
  { name: "두피 주사", nameEn: "Scalp injection", subcategory: "hair_loss_treatment", minutes: 45, weight: 1 },
];

/**
 * 세부 분야 수요 가중치: 외국인 수요가 많은 분야에 몰아줌
 * (성형 수술 > 눈·코·안면윤곽, 피부·미용 시술 > 리프팅(시술)·쁘띠·스킨부스터)
 */
export const SUBCATEGORY_DEMAND: Partial<Record<ProcedureSubcategoryId, number>> = {
  eye: 10,
  nose: 9,
  facial_contour: 7,
  breast: 2,
  liposuction_graft: 3,
  surgical_lifting: 2,
  laser_pigment: 3,
  nonsurgical_lifting: 9,
  petit: 8,
  acne_scar: 2,
  skin_booster: 7,
  body_nonsurgical: 1,
  dental_aesthetic: 3,
  orthodontics: 1,
  implant_prosthetic: 1,
  vision_correction: 3,
  lens_implant: 1,
  hair_transplant: 2,
  hair_loss_treatment: 1,
};

// ─────────────────────────────────────────────
// 통역사 30명 (가상 인물)
// ─────────────────────────────────────────────
export type ScheduleKind = "fulltime" | "weekdays" | "weekdays_pm" | "weekends" | "part_mwf" | "part_tts" | "weekends_mon";

const range = (days: number[], start: string, end: string): AvailabilitySlot[] =>
  days.map((weekday) => ({ weekday, start, end }));

/** weekday 0=일 ~ 6=토 */
export const SCHEDULES: Record<ScheduleKind, AvailabilitySlot[]> = {
  fulltime: [...range([1, 2, 3, 4, 5], "09:00", "19:00"), ...range([6], "10:00", "16:00")],
  weekdays: range([1, 2, 3, 4, 5], "09:00", "18:00"),
  weekdays_pm: range([1, 2, 3, 4, 5], "13:00", "19:00"),
  weekends: [...range([5], "14:00", "19:00"), ...range([6, 0], "09:00", "19:00")],
  part_mwf: range([1, 3, 5], "09:00", "19:00"),
  part_tts: range([2, 4, 6], "09:00", "19:00"),
  weekends_mon: range([6, 0, 1], "09:00", "19:00"),
};

export type InterpreterSeed = {
  name: string;
  languages: LanguageSkill[];
  home: HomeArea;
  schedule: ScheduleKind;
  /** 한 분야 경험이 몰린 전문가형이면 그 분야 */
  expert?: ProcedureSubcategoryId;
};

export const INTERPRETERS: InterpreterSeed[] = [
  { name: "김서연", languages: [{ language: "en", grade: "S" }, { language: "ja", grade: "B" }], home: "강남구", schedule: "fulltime", expert: "eye" },
  { name: "이준서", languages: [{ language: "en", grade: "A" }], home: "마포구", schedule: "fulltime" },
  { name: "박지안", languages: [{ language: "zh", grade: "S" }], home: "송파구", schedule: "fulltime", expert: "facial_contour" },
  { name: "최유나", languages: [{ language: "ja", grade: "S" }], home: "서초구", schedule: "fulltime", expert: "nonsurgical_lifting" },
  { name: "정다은", languages: [{ language: "ja", grade: "A" }, { language: "en", grade: "B" }], home: "용산구", schedule: "weekdays_pm" },
  { name: "강민서", languages: [{ language: "zh", grade: "A" }], home: "영등포구", schedule: "fulltime" },
  { name: "조하늘", languages: [{ language: "en", grade: "B" }], home: "성동구", schedule: "weekends" },
  { name: "윤소정", languages: [{ language: "th", grade: "A" }, { language: "en", grade: "B" }], home: "광진구", schedule: "fulltime" },
  { name: "장태윤", languages: [{ language: "ja", grade: "B" }], home: "동작구", schedule: "part_mwf" },
  { name: "임수빈", languages: [{ language: "zh", grade: "B" }, { language: "en", grade: "C" }], home: "관악구", schedule: "part_tts" },
  { name: "한예린", languages: [{ language: "en", grade: "A" }, { language: "zh", grade: "B" }], home: "강남구", schedule: "fulltime" },
  { name: "오지훈", languages: [{ language: "ja", grade: "A" }], home: "마포구", schedule: "fulltime", expert: "nose" },
  { name: "서민지", languages: [{ language: "th", grade: "S" }], home: "송파구", schedule: "fulltime", expert: "petit" },
  { name: "신동현", languages: [{ language: "en", grade: "C" }], home: "노원구", schedule: "fulltime" },
  { name: "권나연", languages: [{ language: "ja", grade: "B" }, { language: "zh", grade: "C" }], home: "성남시 분당구", schedule: "weekdays" },
  { name: "황보람", languages: [{ language: "zh", grade: "A" }], home: "강동구", schedule: "fulltime" },
  { name: "안지호", languages: [{ language: "en", grade: "S" }], home: "서초구", schedule: "weekdays", expert: "nose" },
  { name: "송하은", languages: [{ language: "ja", grade: "C" }], home: "은평구", schedule: "weekends" },
  { name: "다나카 유키", languages: [{ language: "ja", grade: "S" }, { language: "en", grade: "B" }], home: "마포구", schedule: "fulltime", expert: "eye" },
  { name: "왕리나", languages: [{ language: "zh", grade: "S" }, { language: "en", grade: "B" }], home: "영등포구", schedule: "fulltime", expert: "skin_booster" },
  { name: "니차 분마", languages: [{ language: "th", grade: "S" }], home: "용산구", schedule: "fulltime" },
  { name: "사라 존슨", languages: [{ language: "en", grade: "S" }], home: "용산구", schedule: "weekdays" },
  { name: "류하준", languages: [{ language: "en", grade: "B" }, { language: "ja", grade: "C" }], home: "성동구", schedule: "weekdays_pm" },
  { name: "문채린", languages: [{ language: "zh", grade: "B" }], home: "강서구", schedule: "part_mwf" },
  { name: "배수정", languages: [{ language: "th", grade: "B" }], home: "금천구", schedule: "part_tts" },
  { name: "백승우", languages: [{ language: "ja", grade: "A" }], home: "송파구", schedule: "weekends_mon" },
  { name: "허윤아", languages: [{ language: "en", grade: "A" }], home: "강남구", schedule: "part_tts" },
  { name: "남궁윤", languages: [{ language: "zh", grade: "C" }, { language: "ja", grade: "C" }], home: "중구", schedule: "fulltime" },
  { name: "유은지", languages: [{ language: "en", grade: "B" }, { language: "th", grade: "C" }], home: "동대문구", schedule: "fulltime" },
  { name: "진서윤", languages: [{ language: "ja", grade: "B" }, { language: "en", grade: "B" }], home: "광진구", schedule: "weekdays" },
];

export const FEEDBACK_SUMMARIES = [
  "설명이 차분하고 환자 안심을 잘 시켜요.",
  "의료 용어 정확도가 높다는 병원 피드백이 많아요.",
  "도착이 항상 여유 있어요.",
  "수술 전후 주의사항 전달이 꼼꼼해요.",
  "환자 응대가 친절하다는 후기가 많아요.",
  "상담 중 비용 설명을 명확하게 전달해요.",
  "동행인이 많은 일정도 잘 조율해요.",
  "신규 통역사로 현장 경험을 쌓는 중이에요.",
];

/** 언어별 요청 비율과 환자 국적 */
export const LANGUAGE_DEMAND = [
  ["ja", 32],
  ["zh", 28],
  ["en", 25],
  ["th", 15],
] as const;

export const NATIONALITIES = {
  en: [["US", 5], ["SG", 2], ["AU", 2], ["GB", 1], ["CA", 1]],
  ja: [["JP", 1]],
  zh: [["CN", 5], ["TW", 3], ["HK", 2]],
  th: [["TH", 1]],
} as const;

export const DECLINE_REASONS = ["schedule_conflict", "personal", "distance", "short_notice"] as const;
