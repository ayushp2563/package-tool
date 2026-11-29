import { describe, expect, it } from "vitest";
import { createLiveOsvClient } from "@/lib/osv/client";
import { mapVulnToFinding } from "@/lib/osv/mapper";

/** Opt-in smoke test against the real api.osv.dev: `npm run test:live`. */
describe.skipIf(!process.env.PACKAGE_TOOL_LIVE)("live OSV smoke test", () => {
  it("returns advisories for lodash 4.17.15 (npm) and guzzle 6.5.4 (Packagist)", async () => {
    const client = createLiveOsvClient();
    const [lodash, guzzle, clean] = await client.query([
      { ecosystem: "npm", name: "lodash", version: "4.17.15" },
      { ecosystem: "Packagist", name: "guzzlehttp/guzzle", version: "6.5.4" },
      { ecosystem: "npm", name: "left-pad", version: "1.3.0" },
    ]);
    expect(lodash.length).toBeGreaterThan(0);
    expect(lodash.some((v) => [v.id, ...(v.aliases ?? [])].includes("CVE-2021-23337"))).toBe(true);
    expect(guzzle.length).toBeGreaterThan(0);
    expect(clean).toEqual([]);

    const finding = mapVulnToFinding(lodash[0], {
      ecosystem: "npm",
      name: "lodash",
      version: "4.17.15",
      resolution: "lockfile",
      dev: false,
      direct: true,
      manifestPath: "package.json",
    })!;
    expect(finding.severity).not.toBe("unknown");
    expect(finding.fixedVersion).toMatch(/^4\.17\./);
  }, 60_000);
});
