import { Siren } from "lucide-react";
import { SeverityBadge } from "@/components/severity-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { AsapAction } from "@/lib/summary";

export function AsapBanner({ actions }: { actions: AsapAction[] }) {
  if (actions.length === 0) return null;
  const projects = new Set(actions.map((a) => a.projectId)).size;
  return (
    <Alert variant="destructive" role="alert" data-testid="asap-banner" className="border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40">
      <Siren />
      <AlertTitle className="text-base">
        Update ASAP: {actions.length} vulnerable package{actions.length === 1 ? "" : "s"} across {projects} project
        {projects === 1 ? "" : "s"}
      </AlertTitle>
      <AlertDescription>
        <ul className="mt-2 space-y-1.5 text-foreground">
          {actions.slice(0, 8).map((a) => (
            <li key={a.key} className="flex flex-wrap items-center gap-2 text-sm" data-testid="asap-item">
              <SeverityBadge severity={a.worstSeverity} />
              <span className="font-medium">{a.projectName}</span>
              <span className="font-mono text-xs">
                {a.packageName} {a.installedVersion} &rarr; {a.targetVersion ?? "no fixed version listed"}
              </span>
            </li>
          ))}
        </ul>
        {actions.length > 8 && <p className="mt-2 text-xs text-muted-foreground">and {actions.length - 8} more below</p>}
      </AlertDescription>
    </Alert>
  );
}
