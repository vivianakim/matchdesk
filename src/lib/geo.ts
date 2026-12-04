export type LatLng = { lat: number; lng: number };

/** 두 지점 사이 직선거리(km) */
export function haversineKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** 병원 간 이동에 필요한 시간(분): 기본 20분 + 직선거리 km당 4분 (서울 시내 대중교통 대략치) */
export function travelMinutes(a: LatLng, b: LatLng) {
  return 20 + Math.round(haversineKm(a, b) * 4);
}

/** 같은 병원에서 다음 통역으로 넘어갈 때 여유 시간(분) */
export const SAME_HOSPITAL_BUFFER_MIN = 15;
