import { TicketsInbox } from "@/components/tickets/tickets-inbox";

export default function TicketsPage() {
  // PC: 상단 바 + 본문 여백을 뺀 높이를 채우고, 목록·상세를 따로 스크롤
  // 휴대폰·좁은 화면: 목록 → 누르면 상세 (뒤로 가기로 목록)
  return (
    <div className="flex flex-col lg:h-[calc(100svh-6.5rem)]">
      <TicketsInbox />
    </div>
  );
}
