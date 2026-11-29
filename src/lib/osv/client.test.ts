import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLiveOsvClient, createOsvClient } from "./client";

const VULN = {
  id: "GHSA-fake-0001",
  summary: "fake",
  affected: [{ package: { ecosystem: "npm", name: "lodash" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "9.9.9" }] }] }],
};

let server: http.Server;
let base = "";
let hits = { batch: 0, vuln: 0, flaky: 0 };
let mode: "ok" | "flaky" | "down" | "short" = "ok";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (mode === "down") {
        res.statusCode = 503;
        return res.end("{}");
      }
      if (mode === "flaky" && hits.flaky++ < 1) {
        res.statusCode = 500;
        return res.end("{}");
      }
      if (req.url === "/v1/querybatch") {
        hits.batch++;
        const { queries } = JSON.parse(body) as { queries: Array<{ package: { name: string } }> };
        const results = queries.map((q) => (q.package.name === "lodash" ? { vulns: [{ id: VULN.id }] } : {}));
        return res.end(JSON.stringify({ results: mode === "short" ? [] : results }));
      }
      if (req.url === `/v1/vulns/${VULN.id}`) {
        hits.vuln++;
        return res.end(JSON.stringify(VULN));
      }
      res.statusCode = 404;
      res.end("{}");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

describe("live OSV client (against a local fake OSV server)", () => {
  it("batches queries, fetches each vuln once, and keeps results index-aligned", async () => {
    hits = { batch: 0, vuln: 0, flaky: 0 };
    mode = "ok";
    const client = createLiveOsvClient({ baseUrl: base });
    const res = await client.query([
      { ecosystem: "npm", name: "lodash", version: "4.17.15" },
      { ecosystem: "npm", name: "clean", version: "1.0.0" },
      { ecosystem: "npm", name: "lodash", version: "4.17.16" },
    ]);
    expect(client.mode).toBe("live");
    expect(res.map((r) => r.length)).toEqual([1, 0, 1]);
    expect(res[0][0].id).toBe(VULN.id);
    expect(hits).toMatchObject({ batch: 1, vuln: 1 });
  });

  it("retries transient 5xx responses", async () => {
    hits = { batch: 0, vuln: 0, flaky: 0 };
    mode = "flaky";
    const client = createLiveOsvClient({ baseUrl: base, retries: 2 });
    const res = await client.query([{ ecosystem: "npm", name: "lodash", version: "1.0.0" }]);
    expect(res[0]).toHaveLength(1);
  });

  it("surfaces OSV_UNAVAILABLE when the service is down", async () => {
    mode = "down";
    const client = createLiveOsvClient({ baseUrl: base, retries: 0 });
    await expect(client.query([{ ecosystem: "npm", name: "x", version: "1.0.0" }])).rejects.toMatchObject({
      code: "OSV_UNAVAILABLE",
    });
  });

  it("surfaces OSV_UNAVAILABLE when the host is unreachable", async () => {
    const client = createLiveOsvClient({ baseUrl: "http://127.0.0.1:1", retries: 0, timeoutMs: 1000 });
    await expect(client.query([{ ecosystem: "npm", name: "x", version: "1.0.0" }])).rejects.toMatchObject({
      code: "OSV_UNAVAILABLE",
    });
  });

  it("rejects malformed batch responses", async () => {
    mode = "short";
    const client = createLiveOsvClient({ baseUrl: base, retries: 0 });
    await expect(client.query([{ ecosystem: "npm", name: "x", version: "1.0.0" }])).rejects.toMatchObject({
      code: "OSV_BAD_RESPONSE",
    });
  });

  it("returns empty results for no queries without calling OSV", async () => {
    const client = createLiveOsvClient({ baseUrl: "http://127.0.0.1:1", retries: 0 });
    expect(await client.query([])).toEqual([]);
  });
});

describe("createOsvClient", () => {
  it("honours PACKAGE_TOOL_OSV=mock", () => {
    const prev = process.env.PACKAGE_TOOL_OSV;
    process.env.PACKAGE_TOOL_OSV = "mock";
    expect(createOsvClient().mode).toBe("mock");
    process.env.PACKAGE_TOOL_OSV = "live";
    expect(createOsvClient().mode).toBe("live");
    process.env.PACKAGE_TOOL_OSV = prev;
  });
});
