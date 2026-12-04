import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { NoticesView } from "@/components/interpreter/notices-view";

export default function InterpreterNoticesPage() {
  // 주소의 공지를 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
      <NoticesView />
    </Suspense>
  );
}
