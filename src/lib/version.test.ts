import { describe, expect, it } from "vitest";
import { compareVersions, isConcreteVersion, isExactVersionRange } from "./version";

describe("compareVersions", () => {
  it("orders numeric segments numerically", () => {
    expect(compareVersions("4.17.9", "4.17.21")).toBe(-1);
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1);
    expect(compareVersions("1.2", "1.2.0")).toBe(0);
  });
  it("ignores v prefix and build metadata", () => {
    expect(compareVersions("v4.4.10", "4.4.10+build5")).toBe(0);
  });
  it("sorts prereleases before the release", () => {
    expect(compareVersions("2.0.0-rc.1", "2.0.0")).toBe(-1);
    expect(compareVersions("2.0.0-rc.2", "2.0.0-rc.10")).toBe(-1);
    expect(compareVersions("2.0.0-alpha", "2.0.0-beta")).toBe(-1);
  });
  it("returns null for unparsable versions", () => {
    expect(compareVersions("dev-master", "1.0.0")).toBeNull();
    expect(isConcreteVersion("^1.2.0")).toBe(false);
    expect(isConcreteVersion("1.2.0")).toBe(true);
  });
  it("recognises exact pins only", () => {
    expect(isExactVersionRange("1.2.3")).toBe(true);
    expect(isExactVersionRange("=1.2.3")).toBe(true);
    expect(isExactVersionRange("^1.2.3")).toBe(false);
    expect(isExactVersionRange("~1.2")).toBe(false);
    expect(isExactVersionRange("*")).toBe(false);
  });
});
