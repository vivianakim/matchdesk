import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ImprovementView } from "@/components/improvements/improvement-view";

export default function ImprovementsPage() {
  // 주소의 이슈 유형을 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <ImprovementView />
    </Suspense>
  );
}
