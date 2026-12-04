/** 통역사 화면 영어 모드용 지명 로마자 표기 (병원 위치) */
const PLACES: Record<string, string> = {
  강남구: "Gangnam-gu",
  서초구: "Seocho-gu",
  중구: "Jung-gu",
  마포구: "Mapo-gu",
  신사동: "Sinsa-dong",
  압구정동: "Apgujeong-dong",
  논현동: "Nonhyeon-dong",
  청담동: "Cheongdam-dong",
  역삼동: "Yeoksam-dong",
  서초동: "Seocho-dong",
  명동: "Myeong-dong",
  서교동: "Seogyo-dong",
};

export function placeName(name: string, locale: "ko" | "en") {
  return locale === "en" ? (PLACES[name] ?? name) : name;
}
