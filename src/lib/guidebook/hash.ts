import { createHash } from "node:crypto";
import { GUIDEBOOKS } from "./content";

/** 원본이 바뀌었는데 PDF를 다시 안 만들었는지 테스트에서 확인하는 값 (서버·스크립트 전용) */
export function guideContentHash() {
  return createHash("sha256").update(JSON.stringify(GUIDEBOOKS)).digest("hex").slice(0, 16);
}
