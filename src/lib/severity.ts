import type { Severity, SeverityCounts, Urgency } from "./types";

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "unknown"];

export function emptyCounts(): SeverityCounts {
  return { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
}

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s);
}

export function normalizeSeverityLabel(label: string | undefined | null): Severity | null {
  if (!label) return null;
  switch (label.trim().toLowerCase()) {
    case "critical":
      return "critical";
    case "high":
    case "important":
      return "high";
    case "moderate":
    case "medium":
      return "medium";
    case "low":
      return "low";
    default:
      return null;
  }
}

export function severityFromScore(score: number | null): Severity {
  if (score === null || Number.isNaN(score)) return "unknown";
  if (score >= 9) return "critical";
  if (score >= 7) return "high";
  if (score >= 4) return "medium";
  if (score > 0) return "low";
  return "unknown";
}

export function urgencyFor(severity: Severity): Urgency {
  if (severity === "critical" || severity === "high") return "asap";
  if (severity === "medium" || severity === "unknown") return "soon";
  return "routine";
}

const CVSS3_WEIGHTS = {
  AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
  AC: { L: 0.77, H: 0.44 },
  UI: { N: 0.85, R: 0.62 },
  CIA: { H: 0.56, L: 0.22, N: 0 },
} as const;

function roundUp1(n: number): number {
  const i = Math.round(n * 100000);
  return i % 10000 === 0 ? i / 100000 : (Math.floor(i / 10000) + 1) / 10;
}

/** CVSS v3.x base score from a vector string, or null if not a parsable v3 vector. */
export function cvss3BaseScore(vector: string): number | null {
  if (!/^CVSS:3\.[01]\//.test(vector)) return null;
  const m: Record<string, string> = {};
  for (const part of vector.split("/").slice(1)) {
    const [k, v] = part.split(":");
    if (k && v) m[k] = v;
  }
  const scopeChanged = m.S === "C";
  const av = CVSS3_WEIGHTS.AV[m.AV as keyof typeof CVSS3_WEIGHTS.AV];
  const ac = CVSS3_WEIGHTS.AC[m.AC as keyof typeof CVSS3_WEIGHTS.AC];
  const ui = CVSS3_WEIGHTS.UI[m.UI as keyof typeof CVSS3_WEIGHTS.UI];
  const c = CVSS3_WEIGHTS.CIA[m.C as keyof typeof CVSS3_WEIGHTS.CIA];
  const i = CVSS3_WEIGHTS.CIA[m.I as keyof typeof CVSS3_WEIGHTS.CIA];
  const a = CVSS3_WEIGHTS.CIA[m.A as keyof typeof CVSS3_WEIGHTS.CIA];
  let pr: number | undefined;
  if (m.PR === "N") pr = 0.85;
  else if (m.PR === "L") pr = scopeChanged ? 0.68 : 0.62;
  else if (m.PR === "H") pr = scopeChanged ? 0.5 : 0.27;
  if ([av, ac, ui, c, i, a, pr].some((v) => v === undefined) || !m.S) return null;

  const iss = 1 - (1 - c) * (1 - i) * (1 - a);
  const impact = scopeChanged ? 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15) : 6.42 * iss;
  if (impact <= 0) return 0;
  const exploitability = 8.22 * av * ac * (pr as number) * ui;
  const raw = scopeChanged ? 1.08 * (impact + exploitability) : impact + exploitability;
  return roundUp1(Math.min(raw, 10));
}
