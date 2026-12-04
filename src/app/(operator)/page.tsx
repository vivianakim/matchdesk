import { KanbanBoard } from "@/components/board/kanban-board";

export default function AssignmentBoardPage() {
  // PC: 상단 바(3.5rem) + 본문 위아래 여백(3rem)을 뺀 높이를 칸반이 채우고, 칸마다 따로 스크롤
  // 휴대폰: 한 칸씩 탭으로 보고 페이지 전체가 스크롤
  return (
    <div className="flex flex-col md:h-[calc(100svh-6.5rem)]">
      <KanbanBoard />
    </div>
  );
}
