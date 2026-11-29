import type { Finding, ProjectRecord, SeverityCounts } from "./types";
import { emptyCounts, severityRank } from "./severity";
import { compareVersions } from "./version";

export interface PortfolioSummary {
  projectCount: number;
  scannedCount: number;
  erroredCount: number;
  neverScannedCount: number;
  counts: SeverityCounts;
  asapCount: number;
  asapProjects: number;
}

export function summarize(projects: ProjectRecord[]): PortfolioSummary {
  const counts = emptyCounts();
  let asapCount = 0;
  let asapProjects = 0;
  let scanned = 0;
  let errored = 0;
  for (const p of projects) {
    const s = p.lastScan;
    if (!s) continue;
    if (s.status === "error") {
      errored++;
      continue;
    }
    scanned++;
    for (const k of Object.keys(counts) as Array<keyof SeverityCounts>) counts[k] += s.counts[k];
    asapCount += s.asapCount;
    if (s.asapCount > 0) asapProjects++;
  }
  return {
    projectCount: projects.length,
    scannedCount: scanned,
    erroredCount: errored,
    neverScannedCount: projects.filter((p) => !p.lastScan).length,
    counts,
    asapCount,
    asapProjects,
  };
}

export interface PortfolioFinding extends Finding {
  projectId: string;
  projectName: string;
}

export function flattenFindings(projects: ProjectRecord[]): PortfolioFinding[] {
  const out: PortfolioFinding[] = [];
  for (const p of projects) {
    if (p.lastScan?.status !== "ok") continue;
    for (const f of p.lastScan.findings) out.push({ ...f, projectId: p.id, projectName: p.name });
  }
  return out.sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.projectName.localeCompare(b.projectName) ||
      a.packageName.localeCompare(b.packageName),
  );
}

export interface AsapAction {
  key: string;
  projectId: string;
  projectName: string;
  ecosystem: Finding["ecosystem"];
  packageName: string;
  installedVersion: string;
  /** Lowest version that clears every ASAP advisory for this package, when known. */
  targetVersion: string | null;
  worstSeverity: Finding["severity"];
  advisoryIds: string[];
  direct: boolean;
}

/** One line per vulnerable package that has critical/high advisories. */
export function asapActions(projects: ProjectRecord[]): AsapAction[] {
  const map = new Map<string, AsapAction>();
  for (const f of flattenFindings(projects)) {
    if (f.urgency !== "asap") continue;
    const key = `${f.projectId}|${f.ecosystem}|${f.packageName}@${f.installedVersion}`;
    const cur = map.get(key);
    if (!cur) {
      map.set(key, {
        key,
        projectId: f.projectId,
        projectName: f.projectName,
        ecosystem: f.ecosystem,
        packageName: f.packageName,
        installedVersion: f.installedVersion,
        targetVersion: f.fixedVersion,
        worstSeverity: f.severity,
        advisoryIds: [f.osvId],
        direct: f.direct,
      });
      continue;
    }
    cur.advisoryIds.push(f.osvId);
    if (severityRank(f.severity) < severityRank(cur.worstSeverity)) cur.worstSeverity = f.severity;
    if (f.fixedVersion && (!cur.targetVersion || (compareVersions(f.fixedVersion, cur.targetVersion) ?? 0) > 0)) {
      cur.targetVersion = f.fixedVersion;
    }
  }
  return [...map.values()].sort(
    (a, b) => severityRank(a.worstSeverity) - severityRank(b.worstSeverity) || a.projectName.localeCompare(b.projectName),
  );
}
