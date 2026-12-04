import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GuideView } from "@/components/interpreter/guide-view";

export default function InterpreterGuidePage() {
  // 주소의 구역을 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
      <GuideView />
    </Suspense>
  );
}
