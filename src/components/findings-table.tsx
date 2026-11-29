import { ExternalLink } from "lucide-react";
import { SeverityBadge } from "@/components/severity-badge";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Finding } from "@/lib/types";

export function FindingsTable({ findings }: { findings: Finding[] }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Severity</TableHead>
            <TableHead>Package</TableHead>
            <TableHead>Installed</TableHead>
            <TableHead>Update to</TableHead>
            <TableHead>Advisory</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {findings.map((f) => (
            <TableRow key={f.id} data-testid="finding-row">
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <SeverityBadge severity={f.severity} />
                  {f.urgency === "asap" && (
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
                      Update ASAP
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <div className="font-medium">{f.packageName}</div>
                <div className="flex gap-1 pt-0.5 text-xs text-muted-foreground">
                  <span>{f.ecosystem === "npm" ? "npm" : "Composer"}</span>
                  {!f.direct && <Badge variant="outline">transitive</Badge>}
                  {f.dev && <Badge variant="outline">dev</Badge>}
                </div>
                <div className="pt-0.5 font-mono text-[11px] text-muted-foreground">{f.manifestPath}</div>
              </TableCell>
              <TableCell className="font-mono text-xs">{f.installedVersion}</TableCell>
              <TableCell className="font-mono text-xs">
                {f.fixedVersion ?? <span className="text-muted-foreground">no fix listed</span>}
              </TableCell>
              <TableCell className="min-w-56 max-w-md whitespace-normal">
                <a
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
                >
                  {f.osvId} <ExternalLink className="size-3" />
                </a>
                <p className="text-xs text-muted-foreground">{f.summary}</p>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
