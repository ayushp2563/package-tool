import { describe, expect, it } from "vitest";
import type { OsvVuln, PackageRef } from "../types";
import { mapVulnToFinding, pickFixedVersion, pickSeverity } from "./mapper";

const pkg = (over: Partial<PackageRef> = {}): PackageRef => ({
  ecosystem: "npm",
  name: "lodash",
  version: "4.17.15",
  resolution: "lockfile",
  dev: false,
  direct: true,
  manifestPath: "package.json",
  ...over,
});

const vuln: OsvVuln = {
  id: "GHSA-test",
  aliases: ["CVE-1"],
  summary: "Bad thing",
  severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }],
  database_specific: { severity: "LOW" },
  affected: [
    {
      package: { ecosystem: "npm", name: "lodash" },
      ranges: [
        { type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.12" }] },
        { type: "SEMVER", events: [{ introduced: "4.17.13" }, { fixed: "4.17.21" }, { fixed: "5.0.0" }] },
      ],
    },
    { package: { ecosystem: "npm", name: "other" }, ranges: [{ type: "SEMVER", events: [{ fixed: "9.9.9" }] }] },
  ],
};

describe("pickSeverity", () => {
  it("prefers CVSS v3 score over database label", () => {
    expect(pickSeverity(vuln)).toEqual({ severity: "critical", score: 9.8 });
  });
  it("falls back to database_specific label, then unknown", () => {
    expect(pickSeverity({ id: "x", database_specific: { severity: "MODERATE" } })).toEqual({ severity: "medium", score: null });
    expect(pickSeverity({ id: "x" })).toEqual({ severity: "unknown", score: null });
    expect(pickSeverity({ id: "x", severity: [{ type: "CVSS_V4", score: "CVSS:4.0/..." }] }).severity).toBe("unknown");
  });
});

describe("pickFixedVersion", () => {
  it("returns the smallest fixed version above the installed one for the same package", () => {
    expect(pickFixedVersion(vuln, pkg())).toBe("4.17.21");
  });
  it("ignores other packages and ecosystems", () => {
    expect(pickFixedVersion(vuln, pkg({ name: "other", version: "1.0.0" }))).toBe("9.9.9");
    expect(pickFixedVersion(vuln, pkg({ ecosystem: "Packagist" }))).toBeNull();
  });
  it("is null when nothing newer is fixed", () => {
    expect(pickFixedVersion(vuln, pkg({ version: "9.0.0" }))).toBeNull();
  });
});

describe("mapVulnToFinding", () => {
  it("builds a finding with urgency and OSV link", () => {
    const f = mapVulnToFinding(vuln, pkg())!;
    expect(f).toMatchObject({
      osvId: "GHSA-test",
      severity: "critical",
      urgency: "asap",
      fixedVersion: "4.17.21",
      installedVersion: "4.17.15",
      aliases: ["CVE-1"],
      url: "https://osv.dev/vulnerability/GHSA-test",
    });
  });
  it("skips unresolved packages", () => {
    expect(mapVulnToFinding(vuln, pkg({ version: null }))).toBeNull();
  });
  it("falls back to first line of details for the summary", () => {
    const f = mapVulnToFinding({ id: "x", details: "First line\nsecond" }, pkg())!;
    expect(f.summary).toBe("First line");
  });
});
