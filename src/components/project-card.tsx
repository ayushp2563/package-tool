"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, GitBranch, HardDrive, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { FindingsTable } from "@/components/findings-table";
import { SEVERITY_TEXT } from "@/components/severity-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SEVERITY_ORDER } from "@/lib/severity";
import type { ProjectRecord } from "@/lib/types";

interface Props {
  project: ProjectRecord;
  scanning: boolean;
  onScan: () => void;
  onRemove: () => void;
}

export function ProjectCard({ project, scanning, onScan, onRemove }: Props) {
  const scan = project.lastScan;
  const [open, setOpen] = useState(true);
  const failed = scan?.status === "error";
  const hasFindings = !!scan && scan.status === "ok" && scan.findings.length > 0;

  return (
    <Card data-testid="project-card" data-project={project.name}>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {project.kind === "github" ? <GitBranch className="size-4" /> : <HardDrive className="size-4" />}
              <span className="truncate">{project.name}</span>
              <Badge variant="outline">{project.kind === "github" ? "GitHub" : "Local"}</Badge>
              {scan?.status === "ok" && scan.asapCount > 0 && (
                <Badge className="bg-red-600 text-white dark:bg-red-500">
                  <AlertTriangle /> Update ASAP
                </Badge>
              )}
              {scan?.status === "ok" && scan.findings.length === 0 && (
                <Badge variant="secondary" className="text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 /> No known vulnerabilities
                </Badge>
              )}
            </CardTitle>
            <p className="truncate font-mono text-xs text-muted-foreground" title={project.source?.url ?? project.rootPath}>
              {project.source?.url ?? project.rootPath}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onScan} disabled={scanning} aria-label={`Scan ${project.name}`}>
              {scanning ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {scan ? "Rescan" : "Scan"}
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={onRemove} disabled={scanning} aria-label={`Remove ${project.name}`}>
              <Trash2 />
            </Button>
          </div>
        </div>

        {scan?.status === "ok" && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {SEVERITY_ORDER.filter((s) => scan.counts[s] > 0).map((s) => (
              <span key={s} className={SEVERITY_TEXT[s]} data-testid={`count-${s}`}>
                <strong>{scan.counts[s]}</strong> {s}
              </span>
            ))}
            <span className="text-muted-foreground">
              {scan.resolvedCount} of {scan.packageCount} packages matched
              {scan.mode === "mock" ? " (mock advisories)" : ""}
            </span>
            <span className="text-muted-foreground">scanned {new Date(scan.scannedAt).toLocaleString()}</span>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {!scan && (
          <p className="text-sm text-muted-foreground">Not scanned yet. Run a scan to check this project against OSV.</p>
        )}

        {failed && scan.error && (
          <Alert variant="destructive" role="alert">
            <AlertTriangle />
            <AlertTitle>Scan failed ({scan.error.code})</AlertTitle>
            <AlertDescription>{scan.error.message}</AlertDescription>
          </Alert>
        )}

        {scan?.status === "ok" && scan.warnings.length > 0 && (
          <Alert>
            <AlertTriangle />
            <AlertTitle>Heads up</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {scan.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {scan?.status === "ok" && scan.unresolved.length > 0 && (
          <p className="text-xs text-muted-foreground" data-testid="unresolved">
            {scan.unresolved.length} package{scan.unresolved.length === 1 ? "" : "s"} could not be matched (no pinned
            version):{" "}
            {scan.unresolved
              .slice(0, 6)
              .map((u) => `${u.name}${u.range ? ` ${u.range}` : ""}`)
              .join(", ")}
            {scan.unresolved.length > 6 ? ", ..." : ""}. Commit a lockfile to check them.
          </p>
        )}

        {hasFindings && (
          <>
            <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              <ChevronDown className={open ? "" : "-rotate-90"} />
              {open ? "Hide" : "Show"} {scan.findings.length} finding{scan.findings.length === 1 ? "" : "s"}
            </Button>
            {open && <FindingsTable findings={scan.findings} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
