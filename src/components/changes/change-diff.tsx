import { cn } from "@/lib/utils";
import { wordDiff, type ChangeItem } from "@/lib/changes/logic";

/** 변경 전·후를 나란히 보여주고 바뀐 단어만 강조해요 (운영자·통역사 화면 공용) */
export function ChangeDiff({ item, labels }: { item: ChangeItem; labels: { before: string; after: string; added: string } }) {
  const isNew = item.before_title === null;
  const diff = wordDiff(item.before, item.after);
  return (
    <div className="space-y-1.5 text-[13px]">
      {!isNew && (
        <div className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs font-semibold text-muted-foreground">{labels.before}</p>
          <p className="mt-0.5 whitespace-pre-line">
            {diff.before.map((p, i) => (
              <span key={i} className={cn(p.type === "del" && "rounded-sm bg-urgent-soft text-urgent line-through")}>
                {p.text}
              </span>
            ))}
          </p>
        </div>
      )}
      <div className="rounded-lg bg-surface px-3 py-2">
        <p className="text-xs font-semibold text-muted-foreground">{isNew ? labels.added : labels.after}</p>
        <p className="mt-0.5 whitespace-pre-line">
          {(isNew ? [{ text: item.after, type: "same" as const }] : diff.after).map((p, i) => (
            <span key={i} className={cn(p.type === "add" && "rounded-sm bg-primary-soft font-semibold text-primary-hover")}>
              {p.text}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
