import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Severity } from "@/lib/types";

const STYLES: Record<Severity, string> = {
  critical: "bg-red-600 text-white dark:bg-red-500",
  high: "bg-orange-500 text-white dark:bg-orange-500",
  medium: "bg-amber-400 text-amber-950",
  low: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  unknown: "bg-muted text-muted-foreground",
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <Badge className={cn("capitalize", STYLES[severity], className)} data-severity={severity}>
      {severity}
    </Badge>
  );
}

export const SEVERITY_TEXT: Record<Severity, string> = {
  critical: "text-red-600 dark:text-red-400",
  high: "text-orange-600 dark:text-orange-400",
  medium: "text-amber-600 dark:text-amber-400",
  low: "text-sky-700 dark:text-sky-300",
  unknown: "text-muted-foreground",
};
