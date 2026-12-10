import type { HttpMethod } from "@/lib/types";
import { cn } from "@/lib/utils";

const SHORT: Record<HttpMethod, string> = {
  GET: "GET",
  POST: "POST",
  PUT: "PUT",
  PATCH: "PATCH",
  DELETE: "DEL",
  HEAD: "HEAD",
  OPTIONS: "OPT",
};

export function MethodBadge({
  method,
  short,
  className,
}: {
  method: HttpMethod;
  short?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-block shrink-0 font-mono text-[11px] font-bold tracking-tight",
        `method-${method}`,
        className,
      )}
    >
      {short ? SHORT[method] : method}
    </span>
  );
}
