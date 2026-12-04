/**
 * 시술 분류 코드표 (supabase/migrations/0002_procedure_classification.sql 과 같은 내용).
 * 매칭 계산과 화면 문구에서 DB 조회 없이 쓰려고 코드에도 둬요.
 */
import type { Language, ProcedureCategoryId, ProcedureSubcategoryId } from "./types";

export const CATEGORY_NAMES: Record<ProcedureCategoryId, { ko: string; en: string }> = {
  plastic_surgery: { ko: "성형 수술", en: "Plastic surgery" },
  skin_aesthetic: { ko: "피부·미용 시술", en: "Skin & aesthetic treatment" },
  dental: { ko: "치과", en: "Dental" },
  ophthalmology: { ko: "안과", en: "Ophthalmology" },
  hair: { ko: "모발", en: "Hair" },
  other: { ko: "기타", en: "Other" },
};

export const SUBCATEGORIES: Record<
  ProcedureSubcategoryId,
  { category: ProcedureCategoryId; ko: string; en: string; defaultSurgery: boolean }
> = {
  eye: { category: "plastic_surgery", ko: "눈", en: "Eye", defaultSurgery: true },
  nose: { category: "plastic_surgery", ko: "코", en: "Nose", defaultSurgery: true },
  facial_contour: { category: "plastic_surgery", ko: "안면윤곽·양악", en: "Facial contouring & jaw", defaultSurgery: true },
  breast: { category: "plastic_surgery", ko: "가슴", en: "Breast", defaultSurgery: true },
  liposuction_graft: { category: "plastic_surgery", ko: "지방흡입·지방이식(수술)", en: "Liposuction & fat grafting", defaultSurgery: true },
  surgical_lifting: { category: "plastic_surgery", ko: "리프팅(수술)", en: "Surgical lifting", defaultSurgery: true },
  laser_pigment: { category: "skin_aesthetic", ko: "레이저·색소", en: "Laser & pigmentation", defaultSurgery: false },
  nonsurgical_lifting: { category: "skin_aesthetic", ko: "리프팅(시술)", en: "Non-surgical lifting", defaultSurgery: false },
  petit: { category: "skin_aesthetic", ko: "쁘띠", en: "Botox & fillers", defaultSurgery: false },
  acne_scar: { category: "skin_aesthetic", ko: "여드름·흉터", en: "Acne & scars", defaultSurgery: false },
  skin_booster: { category: "skin_aesthetic", ko: "스킨부스터·관리", en: "Skin boosters & care", defaultSurgery: false },
  body_nonsurgical: { category: "skin_aesthetic", ko: "바디 시술(비수술)", en: "Non-surgical body treatment", defaultSurgery: false },
  dental_aesthetic: { category: "dental", ko: "심미", en: "Cosmetic dentistry", defaultSurgery: false },
  orthodontics: { category: "dental", ko: "교정", en: "Orthodontics", defaultSurgery: false },
  implant_prosthetic: { category: "dental", ko: "임플란트·보철", en: "Implants & prosthetics", defaultSurgery: true },
  vision_correction: { category: "ophthalmology", ko: "시력교정", en: "Vision correction", defaultSurgery: true },
  lens_implant: { category: "ophthalmology", ko: "렌즈삽입", en: "Lens implant (ICL)", defaultSurgery: true },
  hair_transplant: { category: "hair", ko: "모발이식", en: "Hair transplant", defaultSurgery: true },
  hair_loss_treatment: { category: "hair", ko: "탈모 치료", en: "Hair loss treatment", defaultSurgery: false },
  health_checkup: { category: "other", ko: "건강검진", en: "Health checkup", defaultSurgery: false },
  weight_management: { category: "other", ko: "비만·체중관리", en: "Weight management", defaultSurgery: false },
  korean_medicine: { category: "other", ko: "한방", en: "Korean medicine", defaultSurgery: false },
};

export const LANGUAGE_NAMES: Record<Language, { ko: string; en: string }> = {
  en: { ko: "영어", en: "English" },
  ja: { ko: "일본어", en: "Japanese" },
  zh: { ko: "중국어", en: "Chinese" },
  th: { ko: "태국어", en: "Thai" },
};
