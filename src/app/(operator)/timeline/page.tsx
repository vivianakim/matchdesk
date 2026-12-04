import { TimelineView } from "@/components/timeline/timeline-view";

export default function TimelinePage() {
  return (
    <div className="flex h-[calc(100svh-8.25rem)] flex-col md:h-[calc(100svh-6.5rem)]">
      <TimelineView />
    </div>
  );
}
