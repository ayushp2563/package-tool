import { describe, expect, it } from "vitest";
import { emptyCounts } from "./severity";
import { asapActions, flattenFindings, summarize } from "./summary";
import type { Finding, ProjectRecord, ScanResult } from "./types";

const finding = (over: Partial<Finding>): Finding => ({
  id: Math.random().toString(),
  osvId: "G-1",
  aliases: [],
  ecosystem: "npm",
  packageName: "lodash",
  installedVersion: "4.17.15",
  fixedVersion: "4.17.20",
  severity: "high",
  cvssScore: null,
  urgency: "asap",
  summary: "",
  url: "",
  manifestPath: "package.json",
  direct: true,
  dev: false,
  ...over,
});

const project = (id: string, scan?: Partial<ScanResult>): ProjectRecord => ({
  id,
  name: `proj-${id}`,
  kind: "local",
  rootPath: `/x/${id}`,
  addedAt: "",
  lastScan: scan
    ? ({
        projectId: id,
        status: "ok",
        findings: [],
        counts: emptyCounts(),
        asapCount: 0,
        ...scan,
      } as ScanResult)
    : undefined,
});

describe("summarize", () => {
  it("aggregates counts and tracks error / unscanned projects", () => {
    const s = summarize([
      project("a", { counts: { ...emptyCounts(), critical: 1, high: 2 }, asapCount: 3 }),
      project("b", { counts: { ...emptyCounts(), low: 4 } }),
      project("c", { status: "error" }),
      project("d"),
    ]);
    expect(s).toMatchObject({
      projectCount: 4,
      scannedCount: 2,
      erroredCount: 1,
      neverScannedCount: 1,
      asapCount: 3,
      asapProjects: 1,
    });
    expect(s.counts).toMatchObject({ critical: 1, high: 2, low: 4 });
  });

  it("handles an empty portfolio", () => {
    expect(summarize([])).toMatchObject({ projectCount: 0, asapCount: 0 });
  });
});

describe("asapActions", () => {
  it("groups advisories per package, picks the highest fix and the worst severity", () => {
    const p = project("a", {
      findings: [
        finding({ osvId: "G-1", severity: "high", fixedVersion: "4.17.20" }),
        finding({ osvId: "G-2", severity: "critical", fixedVersion: "4.17.21" }),
        finding({ osvId: "G-3", severity: "medium", urgency: "soon" }),
        finding({ osvId: "G-4", packageName: "minimist", installedVersion: "1.2.0", fixedVersion: null }),
      ],
    });
    const actions = asapActions([p]);
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({
      packageName: "lodash",
      worstSeverity: "critical",
      targetVersion: "4.17.21",
      advisoryIds: ["G-2", "G-1"],
    });
    expect(actions[1]).toMatchObject({ packageName: "minimist", targetVersion: null });
  });

  it("ignores failed scans", () => {
    expect(asapActions([project("a", { status: "error", findings: [finding({})] })])).toEqual([]);
    expect(flattenFindings([project("a", { status: "error", findings: [finding({})] })])).toEqual([]);
  });
});
