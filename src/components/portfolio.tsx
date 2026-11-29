"use client";

import { AlertCircle, FolderSearch, Loader2, ScanSearch, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddProjectForm, type AddInput } from "@/components/add-project-form";
import { AsapBanner } from "@/components/asap-banner";
import { ProjectCard } from "@/components/project-card";
import { SEVERITY_TEXT } from "@/components/severity-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SEVERITY_ORDER } from "@/lib/severity";
import { asapActions, summarize } from "@/lib/summary";
import type { ProjectRecord } from "@/lib/types";

interface Health {
  osvMode: "mock" | "live";
  githubTokenConfigured: boolean;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
  } catch {
    throw new Error("Could not reach the PACKAGE TOOL server. Is `npm run dev` still running?");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  return body as T;
}

export function Portfolio() {
  const [projects, setProjects] = useState<ProjectRecord[] | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [scanning, setScanning] = useState<string | "all" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [p, h] = await Promise.all([
        api<{ projects: ProjectRecord[] }>("/api/projects"),
        api<Health>("/api/health"),
      ]);
      setProjects(p.projects);
      setHealth(h);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load projects");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function scan(projectId?: string) {
    setScanning(projectId ?? "all");
    setNotice(null);
    try {
      const res = await api<{ projects: ProjectRecord[] }>("/api/scan", {
        method: "POST",
        body: JSON.stringify({ projectId }),
      });
      setProjects(res.projects);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setScanning(null);
    }
  }

  async function add(input: AddInput): Promise<string | null> {
    setAdding(true);
    setNotice(null);
    try {
      const res = await api<{ projects: ProjectRecord[]; created: number; skipped?: string[] }>("/api/projects", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setProjects((await api<{ projects: ProjectRecord[] }>("/api/projects")).projects);
      const names = res.projects.map((p) => p.name).join(", ");
      setNotice(
        res.created === 0
          ? `${names} was already registered.`
          : `Added ${res.created} project${res.created === 1 ? "" : "s"}: ${names}. Scanning...`,
      );
      for (const p of res.projects) await scan(p.id);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Could not add project";
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/projects/${id}`, { method: "DELETE" });
      setProjects((prev) => prev?.filter((p) => p.id !== id) ?? prev);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not remove project");
    }
  }

  const summary = useMemo(() => (projects ? summarize(projects) : null), [projects]);
  const actions = useMemo(() => (projects ? asapActions(projects) : []), [projects]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldCheck className="size-6" /> PACKAGE TOOL
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            One place to see which of your Node and PHP projects still ship a vulnerable package, and what to update first.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {health && (
            <Badge variant={health.osvMode === "mock" ? "secondary" : "outline"} data-testid="osv-mode">
              OSV: {health.osvMode === "mock" ? "mock advisories" : "live"}
            </Badge>
          )}
          <Button onClick={() => scan()} disabled={!projects?.length || scanning !== null}>
            {scanning === "all" ? <Loader2 className="animate-spin" /> : <ScanSearch />} Scan all
          </Button>
        </div>
      </header>

      {loadError && (
        <Alert variant="destructive" role="alert" data-testid="load-error">
          <AlertCircle />
          <AlertTitle>Could not load your portfolio</AlertTitle>
          <AlertDescription>
            <p>{loadError}</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert data-testid="notice">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <AsapBanner actions={actions} />

      {summary && summary.projectCount > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6" aria-label="Portfolio summary">
          <Stat label="Projects" value={summary.projectCount} />
          <Stat label="Update ASAP" value={summary.asapCount} tone={summary.asapCount ? "text-red-600 dark:text-red-400" : undefined} />
          {SEVERITY_ORDER.filter((s) => s !== "unknown").map((s) => (
            <Stat key={s} label={s} value={summary.counts[s]} tone={summary.counts[s] ? SEVERITY_TEXT[s] : undefined} />
          ))}
        </section>
      )}

      <AddProjectForm busy={adding} githubTokenConfigured={health?.githubTokenConfigured ?? false} onAdd={add} />

      <section className="space-y-3" aria-label="Projects">
        {projects === null && !loadError && <LoadingState />}
        {projects?.length === 0 && <EmptyState />}
        {projects?.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            scanning={scanning === "all" || scanning === p.id}
            onScan={() => void scan(p.id)}
            onRemove={() => void remove(p.id)}
          />
        ))}
      </section>
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <Card size="sm" data-testid={`stat-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <CardContent className="space-y-0.5">
        <div className={`text-2xl font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
        <div className="text-xs capitalize text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );
}

function LoadingState() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading projects" data-testid="loading">
      {[0, 1].map((i) => (
        <Card key={i}>
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-80 max-w-full" />
            <Skeleton className="h-16 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <Card data-testid="empty-state">
      <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
        <FolderSearch className="size-8 text-muted-foreground" />
        <h2 className="text-base font-medium">No projects registered yet</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Add a folder or a GitHub repository above. PACKAGE TOOL reads package.json / composer.json and their lockfiles,
          then checks every pinned version against OSV.
        </p>
      </CardContent>
    </Card>
  );
}
