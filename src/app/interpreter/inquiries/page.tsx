import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { InquiriesView } from "@/components/interpreter/inquiries-view";

export default function InterpreterInquiriesPage() {
  // 주소의 문의를 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
      <InquiriesView />
    </Suspense>
  );
}
