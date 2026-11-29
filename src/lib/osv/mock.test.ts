import { describe, expect, it } from "vitest";
import { createMockOsvClient, isAffected } from "./mock";

describe("mock OSV client", () => {
  const client = createMockOsvClient();

  it("reports mode and returns index-aligned results", async () => {
    expect(client.mode).toBe("mock");
    const res = await client.query([
      { ecosystem: "npm", name: "lodash", version: "4.17.15" },
      { ecosystem: "npm", name: "lodash", version: "4.17.21" },
      { ecosystem: "Packagist", name: "guzzlehttp/guzzle", version: "6.5.4" },
    ]);
    expect(res[0].map((v) => v.id).sort()).toEqual(["GHSA-35jh-r3h4-6jhm", "GHSA-p6mc-m468-83gw"]);
    expect(res[1]).toEqual([]);
    expect(res[2].map((v) => v.id)).toEqual(["GHSA-mock-guzzle-0001"]);
  });

  it("evaluates multi-range events", () => {
    const g = (version: string) => ({ ecosystem: "Packagist" as const, name: "guzzlehttp/guzzle", version });
    const v = createMockOsvClient;
    void v;
    const vuln = (async () => (await client.query([g("7.0.0")]))[0][0])();
    return vuln.then((found) => {
      expect(found).toBeDefined();
      expect(isAffected(found, g("6.5.8"))).toBe(false);
      expect(isAffected(found, g("7.1.0"))).toBe(true);
      expect(isAffected(found, g("7.4.5"))).toBe(false);
    });
  });

  it("does not match other ecosystems with the same name", async () => {
    const res = await client.query([{ ecosystem: "Packagist", name: "lodash", version: "4.17.15" }]);
    expect(res[0]).toEqual([]);
  });
});
