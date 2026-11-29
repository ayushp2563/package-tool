import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockOsvClient } from "@/lib/osv/mock";
import type { OsvClient } from "@/lib/osv/client";
import { Registry } from "@/lib/registry";
import { FIXTURES, copyFixture, makeTmp } from "./helpers/tmp";

let dataDir: string;
let registry: Registry;
const cleanup: string[] = [];

beforeEach(async () => {
  dataDir = await makeTmp("pt-data-");
  cleanup.push(dataDir);
  registry = new Registry({ dataDir, workspaceDir: path.resolve(FIXTURES, ".."), osv: createMockOsvClient() });
});
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

const ids = (fs: Array<{ osvId: string }>) => fs.map((f) => f.osvId).sort();

describe("register -> scan (local, mock OSV)", () => {
  it("finds vulnerable Node packages from the lockfile, with severities and fixes", async () => {
    const { project, created } = await registry.addLocal("fixtures/node-vulnerable");
    expect(created).toBe(true);
    expect(project).toMatchObject({ kind: "local", name: "node-vulnerable" });

    const [scan] = await registry.scan(project.id);
    expect(scan).toMatchObject({ status: "ok", mode: "mock", packageCount: 3, resolvedCount: 3 });
    expect(ids(scan.findings)).toEqual(["GHSA-35jh-r3h4-6jhm", "GHSA-mock-low-0001", "GHSA-p6mc-m468-83gw", "GHSA-xvch-5gv4-984h"]);
    expect(scan.counts).toMatchObject({ critical: 1, high: 2, low: 1 });
    expect(scan.asapCount).toBe(3);

    const minimist = scan.findings.find((f) => f.packageName === "minimist")!;
    expect(minimist).toMatchObject({ severity: "critical", urgency: "asap", fixedVersion: "1.2.6", installedVersion: "1.2.0" });
    const dev = scan.findings.find((f) => f.packageName === "pt-mock-low")!;
    expect(dev).toMatchObject({ dev: true, urgency: "routine" });
    // most severe first
    expect(scan.findings[0].severity).toBe("critical");
  });

  it("finds vulnerable PHP packages from composer.lock", async () => {
    const { project } = await registry.addLocal("fixtures/php-vulnerable");
    const [scan] = await registry.scan(project.id);
    expect(scan.status).toBe("ok");
    expect(scan.manifests).toEqual([{ ecosystem: "Packagist", path: "composer.json", lockfile: "composer.lock" }]);
    expect(scan.packageCount).toBe(4);
    expect(ids(scan.findings)).toEqual(["GHSA-mock-guzzle-0001", "GHSA-mock-symfony-0001"]);
    const guzzle = scan.findings.find((f) => f.packageName === "guzzlehttp/guzzle")!;
    expect(guzzle).toMatchObject({ ecosystem: "Packagist", severity: "high", urgency: "asap", fixedVersion: "6.5.8", installedVersion: "6.5.4" });
    expect(scan.findings.find((f) => f.packageName === "symfony/http-kernel")).toMatchObject({
      severity: "medium",
      urgency: "soon",
      installedVersion: "4.4.10",
      direct: true,
    });
  });

  it("reports a clean project with no findings", async () => {
    const { project } = await registry.addLocal("fixtures/node-clean");
    const [scan] = await registry.scan(project.id);
    expect(scan).toMatchObject({ status: "ok", findings: [], asapCount: 0 });
  });

  it("marks range-only dependencies unresolved and still checks exact pins", async () => {
    const { project } = await registry.addLocal("fixtures/node-no-lockfile");
    const [scan] = await registry.scan(project.id);
    expect(scan.unresolved.map((u) => u.name)).toEqual(["lodash"]);
    expect(scan.unresolved[0].range).toBe("^4.17.0");
    expect(scan.warnings.join(" ")).toMatch(/no lockfile/);
    expect(scan.findings.map((f) => f.packageName)).toEqual(["minimist"]);

    const php = await registry.addLocal("fixtures/php-no-lockfile");
    const [phpScan] = await registry.scan(php.project.id);
    expect(phpScan.unresolved.map((u) => u.name)).toEqual(["guzzlehttp/guzzle"]);
    expect(phpScan.findings).toEqual([]);
  });

  it("persists projects and the last scan across registry instances", async () => {
    const { project } = await registry.addLocal("fixtures/node-vulnerable");
    await registry.scan(project.id);
    const reopened = new Registry({ dataDir });
    const [again] = await reopened.list();
    expect(again.id).toBe(project.id);
    expect(again.lastScan?.findings).toHaveLength(4);
  });

  it("registers each path once", async () => {
    const a = await registry.addLocal("fixtures/node-vulnerable");
    const b = await registry.addLocal(path.join(FIXTURES, "node-vulnerable"));
    expect(b.created).toBe(false);
    expect(b.project.id).toBe(a.project.id);
    expect(await registry.list()).toHaveLength(1);
  });

  it("scans every project when no id is given", async () => {
    await registry.addLocal("fixtures/node-vulnerable");
    await registry.addLocal("fixtures/php-vulnerable");
    const results = await registry.scan();
    expect(results).toHaveLength(2);
    expect(results.reduce((n, r) => n + r.asapCount, 0)).toBe(4);
  });

  it("removes projects", async () => {
    const { project } = await registry.addLocal("fixtures/node-clean");
    expect(await registry.remove(project.id)).toBe(true);
    expect(await registry.remove(project.id)).toBe(false);
    expect(await registry.list()).toEqual([]);
  });

  it("handles concurrent registrations without losing writes", async () => {
    await Promise.all(
      ["node-vulnerable", "node-clean", "node-no-lockfile", "php-vulnerable", "php-no-lockfile"].map((f) =>
        registry.addLocal(`fixtures/${f}`),
      ),
    );
    expect(await registry.list()).toHaveLength(5);
  });
});

describe("bulk registration", () => {
  it("adds every sub-folder with a manifest and reports the rest as skipped", async () => {
    const parent = await makeTmp("pt-parent-");
    cleanup.push(parent);
    await copyFixture("node-vulnerable", path.join(parent, "a"));
    await copyFixture("php-vulnerable", path.join(parent, "b"));
    await fs.mkdir(path.join(parent, "docs"));
    await fs.mkdir(path.join(parent, ".hidden"));
    const res = await registry.addLocalBulk(parent);
    expect(res.added.map((p) => p.name).sort()).toEqual(["a", "b"]);
    expect(res.skipped).toEqual(["docs"]);
    const again = await registry.addLocalBulk(parent);
    expect(again.added).toEqual([]);
    expect(again.existing).toHaveLength(2);
  });

  it("errors when nothing under the parent has a manifest", async () => {
    const parent = await makeTmp("pt-empty-");
    cleanup.push(parent);
    await expect(registry.addLocalBulk(parent)).rejects.toMatchObject({ code: "NO_MANIFESTS" });
  });
});

describe("error states", () => {
  it("rejects missing paths, files, and folders without manifests", async () => {
    await expect(registry.addLocal("fixtures/does-not-exist")).rejects.toMatchObject({ code: "PATH_NOT_FOUND", status: 404 });
    await expect(registry.addLocal("")).rejects.toMatchObject({ code: "INVALID_PATH" });
    await expect(registry.addLocal("README.md")).rejects.toMatchObject({ code: expect.stringMatching(/NOT_A_DIRECTORY|PATH_NOT_FOUND/) });
    const empty = await makeTmp("pt-nomanifest-");
    cleanup.push(empty);
    await expect(registry.addLocal(empty)).rejects.toMatchObject({ code: "NO_MANIFESTS" });
  });

  it("records an error scan when OSV is unreachable (and recovers on the next scan)", async () => {
    const { project } = await registry.addLocal("fixtures/node-vulnerable");
    const down: OsvClient = {
      mode: "live",
      query: async () => {
        const { AppError } = await import("@/lib/errors");
        throw new AppError("OSV_UNAVAILABLE", "Could not reach OSV", 502);
      },
    };
    const failing = new Registry({ dataDir, osv: down });
    const [bad] = await failing.scan(project.id);
    expect(bad).toMatchObject({ status: "error", error: { code: "OSV_UNAVAILABLE" }, findings: [] });
    expect((await registry.get(project.id))?.lastScan?.status).toBe("error");
    const [good] = await registry.scan(project.id);
    expect(good.status).toBe("ok");
  });

  it("reports a deleted project folder as PATH_MISSING", async () => {
    const dir = await makeTmp("pt-gone-");
    cleanup.push(dir);
    await copyFixture("node-vulnerable", path.join(dir, "p"));
    const { project } = await registry.addLocal(path.join(dir, "p"));
    await fs.rm(path.join(dir, "p"), { recursive: true });
    const [scan] = await registry.scan(project.id);
    expect(scan).toMatchObject({ status: "error", error: { code: "PATH_MISSING" } });
  });

  it("reports unparsable manifests as warnings without failing the whole scan", async () => {
    const dir = await makeTmp("pt-badjson-");
    cleanup.push(dir);
    await fs.mkdir(path.join(dir, "api"));
    await fs.writeFile(path.join(dir, "package.json"), "{ not json");
    await copyFixture("php-vulnerable", path.join(dir, "api"));
    const { project } = await registry.addLocal(dir);
    const [scan] = await registry.scan(project.id);
    expect(scan.status).toBe("ok");
    expect(scan.warnings.some((w) => w.includes("package.json") && w.includes("could not be parsed"))).toBe(true);
    expect(scan.findings.length).toBe(2);
  });

  it("errors for an unknown project id and a corrupt registry file", async () => {
    await expect(registry.scan("nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await fs.writeFile(path.join(dataDir, "registry.json"), "garbage");
    await expect(registry.list()).rejects.toMatchObject({ code: "REGISTRY_CORRUPT" });
  });

  it("monorepo: finds manifests in nested folders of one project", async () => {
    const dir = await makeTmp("pt-mono-");
    cleanup.push(dir);
    await copyFixture("node-vulnerable", path.join(dir, "web"));
    await copyFixture("php-vulnerable", path.join(dir, "api"));
    const { project } = await registry.addLocal(dir);
    const [scan] = await registry.scan(project.id);
    expect(scan.manifests.map((m) => m.path).sort()).toEqual(["api/composer.json", "web/package.json"]);
    expect(new Set(scan.findings.map((f) => f.manifestPath))).toEqual(new Set(["api/composer.json", "web/package.json"]));
  });
});
