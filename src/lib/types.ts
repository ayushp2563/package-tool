export type Ecosystem = "npm" | "Packagist";
export type Severity = "critical" | "high" | "medium" | "low" | "unknown";
export type Urgency = "asap" | "soon" | "routine";
export type Resolution = "lockfile" | "declared-exact" | "unresolved";

export interface PackageRef {
  ecosystem: Ecosystem;
  name: string;
  /** Concrete installed version, or null when only a range is known. */
  version: string | null;
  /** Declared range from the manifest, when known. */
  range?: string;
  resolution: Resolution;
  dev: boolean;
  direct: boolean;
  /** Manifest path relative to the project root. */
  manifestPath: string;
}

export interface ManifestInfo {
  ecosystem: Ecosystem;
  /** Manifest path relative to the project root (posix separators). */
  path: string;
  lockfile: string | null;
}

export interface OsvAffectedRange {
  type: string;
  events: Array<{ introduced?: string; fixed?: string; last_affected?: string; limit?: string }>;
}

export interface OsvVuln {
  id: string;
  aliases?: string[];
  summary?: string;
  details?: string;
  modified?: string;
  severity?: Array<{ type: string; score: string }>;
  database_specific?: { severity?: string; [k: string]: unknown };
  affected?: Array<{
    package?: { ecosystem: string; name: string };
    ranges?: OsvAffectedRange[];
    versions?: string[];
  }>;
  references?: Array<{ type?: string; url: string }>;
}

export interface Finding {
  id: string;
  osvId: string;
  aliases: string[];
  ecosystem: Ecosystem;
  packageName: string;
  installedVersion: string;
  fixedVersion: string | null;
  severity: Severity;
  cvssScore: number | null;
  urgency: Urgency;
  summary: string;
  url: string;
  manifestPath: string;
  direct: boolean;
  dev: boolean;
}

export type SeverityCounts = Record<Severity, number>;

export interface ScanError {
  code: string;
  message: string;
}

export interface ScanResult {
  projectId: string;
  scannedAt: string;
  durationMs: number;
  mode: "mock" | "live";
  status: "ok" | "error";
  error?: ScanError;
  manifests: ManifestInfo[];
  packageCount: number;
  resolvedCount: number;
  unresolved: Array<Pick<PackageRef, "ecosystem" | "name" | "range" | "manifestPath">>;
  warnings: string[];
  findings: Finding[];
  counts: SeverityCounts;
  /** Findings that need an update ASAP (critical/high). */
  asapCount: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  kind: "local" | "github";
  /** Absolute directory that is scanned (the checkout for GitHub projects). */
  rootPath: string;
  source?: { url: string; owner: string; repo: string; host: string };
  addedAt: string;
  lastScan?: ScanResult;
}

export type Env = Record<string, string | undefined>;
