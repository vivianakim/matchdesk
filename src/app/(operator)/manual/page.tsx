import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ManualView } from "@/components/manual/manual-view";

export default function ManualPage() {
  // 주소의 구역·돌아갈 이슈를 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <ManualView />
    </Suspense>
  );
}
