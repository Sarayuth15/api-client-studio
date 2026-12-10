import { statusCategory } from "@/lib/response/parser";
import { cn } from "@/lib/utils";

const COLORS = {
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  redirect: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  client: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  server: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  unknown: "bg-muted text-muted-foreground",
} as const;

export function StatusBadge({
  status,
  text,
  className,
}: {
  status: number;
  text?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-semibold",
        COLORS[statusCategory(status)],
        className,
      )}
    >
      {status > 0 ? status : "—"}
      {text ? <span className="font-sans font-medium">{text}</span> : null}
    </span>
  );
}
