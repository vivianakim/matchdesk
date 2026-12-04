// 가상 데이터를 만들어 Supabase에 넣어요. 기존 데이터·알림이 지워지고 데모 시계도 시작 시각으로 (화면의 초기화 버튼과 같음).
// 실행: npm run db:seed
import { createClient } from "@supabase/supabase-js";
import { generateSeedData } from "@/lib/seed/generate";
import { DEMO_START_ISO } from "@/lib/demo-clock-constants";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Supabase 환경 변수가 비어 있어요. .env.local 을 확인해 주세요.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const data = generateSeedData();

const { data: counts, error } = await supabase.rpc("reset_demo", { payload: data, start_at: DEMO_START_ISO });
if (error) {
  console.error("시드 실패:", error.message);
  process.exit(1);
}
console.log("가상 데이터를 넣었어요:", counts);
