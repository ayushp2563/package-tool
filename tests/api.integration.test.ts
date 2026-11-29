import { promises as fs } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FIXTURES, makeTmp } from "./helpers/tmp";

/**
 * Drives the real Next.js route handlers (the same functions `next dev` serves)
 * with Request objects, using mock OSV and a throwaway data dir.
 */
let dataDir: string;
let routes: {
  projects: typeof import("@/app/api/projects/route");
  project: typeof import("@/app/api/projects/[id]/route");
  scan: typeof import("@/app/api/scan/route");
  findings: typeof import("@/app/api/findings/route");
  health: typeof import("@/app/api/health/route");
};

const post = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeAll(async () => {
  dataDir = await makeTmp("pt-api-");
  process.env.PACKAGE_TOOL_OSV = "mock";
  process.env.PACKAGE_TOOL_DATA_DIR = dataDir;
  process.env.PACKAGE_TOOL_WORKSPACE = path.resolve(FIXTURES, "..");
  routes = {
    projects: await import("@/app/api/projects/route"),
    project: await import("@/app/api/projects/[id]/route"),
    scan: await import("@/app/api/scan/route"),
    findings: await import("@/app/api/findings/route"),
    health: await import("@/app/api/health/route"),
  };
});
afterAll(() => fs.rm(dataDir, { recursive: true, force: true }));

describe("HTTP API", () => {
  it("starts empty", async () => {
    const res = await routes.projects.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ projects: [] });
    const f = await (await routes.findings.GET()).json();
    expect(f.findings).toEqual([]);
    expect(f.summary.projectCount).toBe(0);
  });

  it("reports mode and token configuration without exposing the token", async () => {
    process.env.GITHUB_TOKEN = "ghp_should_not_leak";
    const body = await (await routes.health.GET(new Request("http://localhost/api/health"))).json();
    delete process.env.GITHUB_TOKEN;
    expect(body).toEqual({ status: "ok", osvMode: "mock", githubTokenConfigured: true });
  });

  it("registers a local path, scans it, and serves findings", async () => {
    const add = await routes.projects.POST(post("/api/projects", { kind: "local", path: "fixtures/node-vulnerable" }));
    expect(add.status).toBe(201);
    const { projects } = await add.json();
    expect(projects[0].name).toBe("node-vulnerable");

    const dup = await routes.projects.POST(post("/api/projects", { kind: "local", path: "fixtures/node-vulnerable" }));
    expect(dup.status).toBe(200);

    await routes.projects.POST(post("/api/projects", { kind: "local", path: "fixtures/php-vulnerable" }));

    const scan = await routes.scan.POST(post("/api/scan", {}));
    expect(scan.status).toBe(200);
    const scanned = (await scan.json()).projects as Array<{ lastScan: { status: string; asapCount: number } }>;
    expect(scanned.map((p) => p.lastScan.status)).toEqual(["ok", "ok"]);

    const { summary, findings } = await (await routes.findings.GET()).json();
    expect(summary).toMatchObject({ projectCount: 2, scannedCount: 2, asapCount: 4, asapProjects: 2 });
    expect(summary.counts).toMatchObject({ critical: 1, high: 3, medium: 1, low: 1 });
    expect(findings[0]).toMatchObject({ severity: "critical", packageName: "minimist", projectName: "node-vulnerable" });
    expect(findings.some((f: { ecosystem: string }) => f.ecosystem === "Packagist")).toBe(true);
  });

  it("scans a single project by id", async () => {
    const { projects } = await (await routes.projects.GET()).json();
    const res = await routes.scan.POST(post("/api/scan", { projectId: projects[0].id }));
    expect(res.status).toBe(200);
    const missing = await routes.scan.POST(post("/api/scan", { projectId: "ffffffffff" }));
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe("NOT_FOUND");
  });

  it("bulk-adds a parent folder", async () => {
    const res = await routes.projects.POST(post("/api/projects", { kind: "local", path: "fixtures", bulk: true }));
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.created).toBe(3);
    expect(body.projects).toHaveLength(5);
  });

  it("returns structured errors for bad input", async () => {
    const bad = await routes.projects.POST(post("/api/projects", { nope: true }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("INVALID_REQUEST");

    const notJson = await routes.projects.POST(new Request("http://localhost/api/projects", { method: "POST", body: "x" }));
    expect(notJson.status).toBe(400);

    const missing = await routes.projects.POST(post("/api/projects", { kind: "local", path: "fixtures/missing" }));
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe("PATH_NOT_FOUND");

    const badUrl = await routes.projects.POST(post("/api/projects", { kind: "github", url: "https://user:pw@github.com/a/b" }));
    expect(badUrl.status).toBe(400);
    expect((await badUrl.json()).error.code).toBe("INVALID_URL");
  });

  it("deletes projects", async () => {
    const { projects } = await (await routes.projects.GET()).json();
    const id = projects[0].id as string;
    const ok = await routes.project.DELETE(new Request("http://localhost"), { params: Promise.resolve({ id }) });
    expect(ok.status).toBe(200);
    const gone = await routes.project.DELETE(new Request("http://localhost"), { params: Promise.resolve({ id }) });
    expect(gone.status).toBe(404);
  });
});
