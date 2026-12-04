import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * 서버 전용 Supabase 클라이언트 (secret key, RLS 우회).
 * 쓰기 작업은 모두 여기로 해요. 브라우저 코드에서 import하면 빌드 오류가 나요.
 */
export function createServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase 환경 변수가 비어 있어요 (.env.local 확인)");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
