import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GuidebookAdmin } from "@/components/changes/guidebook-admin";

export default function GuidebookAdminPage() {
  // 주소의 구역(?section=)을 읽는 부분만 브라우저에서 그려요
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <GuidebookAdmin />
    </Suspense>
  );
}
