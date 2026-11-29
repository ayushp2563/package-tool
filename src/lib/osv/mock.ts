import type { OsvVuln } from "../types";
import type { OsvClient, OsvQuery } from "./client";
import { compareVersions } from "../version";

/**
 * Offline advisory table for tests and demos (PACKAGE_TOOL_OSV=mock).
 * Entries use OSV's schema so the same mapper handles mock and live data.
 * Summaries are abbreviated; treat this as test data, not an advisory source.
 */
export const MOCK_VULNS: OsvVuln[] = [
  {
    id: "GHSA-xvch-5gv4-984h",
    aliases: ["CVE-2021-44906"],
    summary: "[mock] Prototype pollution in minimist",
    database_specific: { severity: "CRITICAL" },
    severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }],
    affected: [
      {
        package: { ecosystem: "npm", name: "minimist" },
        ranges: [{ type: "SEMVER", events: [{ introduced: "1.0.0" }, { fixed: "1.2.6" }] }],
      },
    ],
  },
  {
    id: "GHSA-p6mc-m468-83gw",
    aliases: ["CVE-2020-8203"],
    summary: "[mock] Prototype pollution in lodash",
    database_specific: { severity: "HIGH" },
    severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:N/I:H/A:H" }],
    affected: [
      {
        package: { ecosystem: "npm", name: "lodash" },
        ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.20" }] }],
      },
    ],
  },
  {
    id: "GHSA-35jh-r3h4-6jhm",
    aliases: ["CVE-2021-23337"],
    summary: "[mock] Command injection in lodash",
    database_specific: { severity: "HIGH" },
    affected: [
      {
        package: { ecosystem: "npm", name: "lodash" },
        ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }],
      },
    ],
  },
  {
    id: "GHSA-mock-guzzle-0001",
    aliases: ["MOCK-2022-0001"],
    summary: "[mock] guzzlehttp/guzzle sensitive header leak on redirect",
    database_specific: { severity: "HIGH" },
    affected: [
      {
        package: { ecosystem: "Packagist", name: "guzzlehttp/guzzle" },
        ranges: [
          {
            type: "ECOSYSTEM",
            events: [{ introduced: "0" }, { fixed: "6.5.8" }, { introduced: "7.0.0" }, { fixed: "7.4.5" }],
          },
        ],
      },
    ],
  },
  {
    id: "GHSA-mock-symfony-0001",
    aliases: ["MOCK-2022-0002"],
    summary: "[mock] symfony/http-kernel information disclosure",
    database_specific: { severity: "MODERATE" },
    affected: [
      {
        package: { ecosystem: "Packagist", name: "symfony/http-kernel" },
        ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "4.4.0" }, { fixed: "4.4.50" }] }],
      },
    ],
  },
  {
    id: "GHSA-mock-low-0001",
    aliases: [],
    summary: "[mock] example low-severity issue in pt-mock-low",
    database_specific: { severity: "LOW" },
    affected: [
      {
        package: { ecosystem: "npm", name: "pt-mock-low" },
        ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "1.3.1" }] }],
      },
    ],
  },
];

export function isAffected(vuln: OsvVuln, q: OsvQuery): boolean {
  for (const aff of vuln.affected ?? []) {
    if (!aff.package || aff.package.ecosystem !== q.ecosystem) continue;
    if (aff.package.name.toLowerCase() !== q.name.toLowerCase()) continue;
    if (aff.versions?.includes(q.version)) return true;
    for (const range of aff.ranges ?? []) {
      let affected = false;
      for (const ev of range.events) {
        if (ev.introduced !== undefined) {
          const c = ev.introduced === "0" ? 1 : compareVersions(q.version, ev.introduced);
          if (c !== null && c >= 0) affected = true;
        } else if (ev.fixed !== undefined) {
          const c = compareVersions(q.version, ev.fixed);
          if (c !== null && c >= 0) affected = false;
        } else if (ev.last_affected !== undefined) {
          const c = compareVersions(q.version, ev.last_affected);
          if (c !== null && c > 0) affected = false;
        }
      }
      if (affected) return true;
    }
  }
  return false;
}

export function createMockOsvClient(vulns: OsvVuln[] = MOCK_VULNS): OsvClient {
  return {
    mode: "mock",
    async query(queries) {
      return queries.map((q) => vulns.filter((v) => isAffected(v, q)));
    },
  };
}
