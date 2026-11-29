import { promises as fs } from "node:fs";
import path from "node:path";
import type { Finding, PackageRef, ProjectRecord, ScanResult } from "../types";
import { AppError } from "../errors";
import { createOsvClient, type OsvClient } from "../osv/client";
import { mapVulnToFinding } from "../osv/mapper";
import { parseComposerProject } from "../parsers/composer";
import { parseNpmProject, type NpmLockKind } from "../parsers/npm";
import { emptyCounts, severityRank } from "../severity";
import { discoverManifests } from "./discover";

async function readIfPresent(file: string): Promise<string | undefined> {
  return fs.readFile(file, "utf8").catch(() => undefined);
}

export async function collectPackages(
  rootPath: string,
): Promise<{
  manifests: Awaited<ReturnType<typeof discoverManifests>>;
  packages: PackageRef[];
  warnings: string[];
}> {
  const manifests = await discoverManifests(rootPath);
  const packages: PackageRef[] = [];
  const warnings: string[] = [];

  for (const m of manifests) {
    try {
      const manifestText = await fs.readFile(path.join(rootPath, m.path), "utf8");
      const lockText = m.lockfile ? await readIfPresent(path.join(rootPath, m.lockfile)) : undefined;
      if (m.ecosystem === "npm") {
        const kind = m.lockfile ? (path.posix.basename(m.lockfile) as NpmLockKind) : undefined;
        packages.push(
          ...parseNpmProject(manifestText, m.path, kind && lockText ? { kind, text: lockText } : undefined),
        );
      } else {
        packages.push(...parseComposerProject(manifestText, m.path, lockText));
      }
      if (!m.lockfile) {
        warnings.push(`${m.path}: no lockfile found; version ranges cannot be matched (exact pins still are)`);
      }
    } catch (err) {
      warnings.push(`${m.path}: could not be parsed (${err instanceof Error ? err.message : "unknown error"})`);
    }
  }
  return { manifests, packages, warnings };
}

export interface ScanOptions {
  osv?: OsvClient;
}

export async function scanProject(project: ProjectRecord, opts: ScanOptions = {}): Promise<ScanResult> {
  const started = Date.now();
  const osv = opts.osv ?? createOsvClient();
  const base = {
    projectId: project.id,
    scannedAt: new Date(started).toISOString(),
    mode: osv.mode,
  } as const;

  try {
    const stat = await fs.stat(project.rootPath).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new AppError("PATH_MISSING", `Project folder no longer exists: ${project.rootPath}`, 404);
    }
    const { manifests, packages, warnings } = await collectPackages(project.rootPath);
    if (manifests.length === 0) {
      warnings.push("No package.json or composer.json found");
    }

    const resolved = packages.filter((p) => p.version !== null);
    const unresolved = packages.filter((p) => p.version === null);
    const results = await osv.query(
      resolved.map((p) => ({ ecosystem: p.ecosystem, name: p.name, version: p.version as string })),
    );

    const findings: Finding[] = [];
    resolved.forEach((pkg, i) => {
      for (const vuln of results[i] ?? []) {
        const f = mapVulnToFinding(vuln, pkg);
        if (f) findings.push(f);
      }
    });
    findings.sort(
      (a, b) =>
        severityRank(a.severity) - severityRank(b.severity) ||
        a.packageName.localeCompare(b.packageName) ||
        a.osvId.localeCompare(b.osvId),
    );
    const unique = [...new Map(findings.map((f) => [f.id, f])).values()];

    const counts = emptyCounts();
    for (const f of unique) counts[f.severity]++;

    return {
      ...base,
      durationMs: Date.now() - started,
      status: "ok",
      manifests: manifests.map(({ ecosystem, path: p, lockfile }) => ({ ecosystem, path: p, lockfile })),
      packageCount: packages.length,
      resolvedCount: resolved.length,
      unresolved: unresolved.map(({ ecosystem, name, range, manifestPath }) => ({
        ecosystem,
        name,
        range,
        manifestPath,
      })),
      warnings,
      findings: unique,
      counts,
      asapCount: unique.filter((f) => f.urgency === "asap").length,
    };
  } catch (err) {
    return failedScan(project.id, osv.mode, err, started);
  }
}

export function failedScan(
  projectId: string,
  mode: "mock" | "live",
  err: unknown,
  started = Date.now(),
): ScanResult {
  return {
    projectId,
    scannedAt: new Date(started).toISOString(),
    mode,
    durationMs: Date.now() - started,
    status: "error",
    error: {
      code: err instanceof AppError ? err.code : "SCAN_FAILED",
      message: err instanceof Error ? err.message : "Scan failed",
    },
    manifests: [],
    packageCount: 0,
    resolvedCount: 0,
    unresolved: [],
    warnings: [],
    findings: [],
    counts: emptyCounts(),
    asapCount: 0,
  };
}
