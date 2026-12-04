import { PhoneIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Contact = { label: string; name: string; phone: string | null };

/** 급할 때 바로 걸 수 있는 전화번호 (요청 상세, 문의 상세) */
export function ContactLinks({ contacts, className }: { contacts: Contact[]; className?: string }) {
  const shown = contacts.filter((c) => c.phone);
  if (shown.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {shown.map((c) => (
        <li key={c.label}>
          <a
            href={`tel:${c.phone}`}
            aria-label={`${c.label} ${c.name}에 전화하기, ${c.phone}`}
            className="flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] transition-colors hover:bg-surface"
          >
            <PhoneIcon className="size-3.5 shrink-0 text-primary" />
            <span className="text-xs text-muted-foreground">{c.label}</span>
            <span>{c.name}</span>
            <span className="font-semibold tabular-nums">{c.phone}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
