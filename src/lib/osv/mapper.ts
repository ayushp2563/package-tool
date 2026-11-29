import type { Finding, OsvVuln, PackageRef, Severity } from "../types";
import { cvss3BaseScore, normalizeSeverityLabel, severityFromScore, urgencyFor } from "../severity";
import { compareVersions } from "../version";

export function pickSeverity(vuln: OsvVuln): { severity: Severity; score: number | null } {
  let score: number | null = null;
  for (const s of vuln.severity ?? []) {
    if (s.type === "CVSS_V3") {
      const v = cvss3BaseScore(s.score);
      if (v !== null && (score === null || v > score)) score = v;
    }
  }
  if (score !== null) return { severity: severityFromScore(score), score };
  const label = normalizeSeverityLabel(vuln.database_specific?.severity);
  return { severity: label ?? "unknown", score: null };
}

/** Smallest "fixed" version above the installed one for this package. */
export function pickFixedVersion(vuln: OsvVuln, pkg: PackageRef): string | null {
  if (!pkg.version) return null;
  const candidates: string[] = [];
  for (const aff of vuln.affected ?? []) {
    if (!aff.package || aff.package.ecosystem !== pkg.ecosystem) continue;
    if (aff.package.name.toLowerCase() !== pkg.name.toLowerCase()) continue;
    for (const range of aff.ranges ?? []) {
      for (const ev of range.events) {
        if (!ev.fixed) continue;
        const cmp = compareVersions(pkg.version, ev.fixed);
        if (cmp !== null && cmp < 0) candidates.push(ev.fixed);
      }
    }
  }
  if (candidates.length === 0) return null;
  return candidates.reduce((a, b) => ((compareVersions(a, b) ?? 0) <= 0 ? a : b));
}

export function mapVulnToFinding(vuln: OsvVuln, pkg: PackageRef): Finding | null {
  if (!pkg.version) return null;
  const { severity, score } = pickSeverity(vuln);
  const summary =
    vuln.summary?.trim() ||
    vuln.details?.trim().split("\n")[0]?.slice(0, 200) ||
    "No description provided";
  return {
    id: `${vuln.id}:${pkg.ecosystem}:${pkg.name}@${pkg.version}:${pkg.manifestPath}`,
    osvId: vuln.id,
    aliases: vuln.aliases ?? [],
    ecosystem: pkg.ecosystem,
    packageName: pkg.name,
    installedVersion: pkg.version,
    fixedVersion: pickFixedVersion(vuln, pkg),
    severity,
    cvssScore: score,
    urgency: urgencyFor(severity),
    summary,
    url: `https://osv.dev/vulnerability/${encodeURIComponent(vuln.id)}`,
    manifestPath: pkg.manifestPath,
    direct: pkg.direct,
    dev: pkg.dev,
  };
}
