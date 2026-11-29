import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockOsvClient } from "@/lib/osv/mock";
import { Registry } from "@/lib/registry";
import { makeBareRemote, makeTmp, pushFixtureUpdate } from "./helpers/tmp";

/**
 * Exercises the real `git clone` / `git fetch` code path against bare repos on
 * disk, selected through PACKAGE_TOOL_GIT_BASE_URL. No network involved.
 */
let base: string;
let dataDir: string;
let registry: Registry;

beforeEach(async () => {
  base = await makeTmp("pt-remote-");
  dataDir = await makeTmp("pt-data-");
  registry = new Registry({
    dataDir,
    env: { ...process.env, PACKAGE_TOOL_GIT_BASE_URL: `file://${base}` },
    osv: createMockOsvClient(),
  });
});
afterEach(async () => {
  await Promise.all([base, dataDir].map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe("GitHub URL registration", () => {
  it("clones a repo, registers it, and scans the checkout", async () => {
    await makeBareRemote(base, "acme", "shop", "node-vulnerable");
    const { project, created } = await registry.addGithub("https://github.com/acme/shop");
    expect(created).toBe(true);
    expect(project).toMatchObject({
      kind: "github",
      name: "acme/shop",
      source: { url: "https://github.com/acme/shop", owner: "acme", repo: "shop", host: "github.com" },
    });
    expect(project.rootPath.startsWith(path.join(dataDir, "clones"))).toBe(true);
    expect(JSON.stringify(project)).not.toMatch(/token|x-access/i);

    const [scan] = await registry.scan(project.id);
    expect(scan.status).toBe("ok");
    expect(scan.asapCount).toBe(3);
    expect(scan.findings.map((f) => f.packageName)).toContain("lodash");
  });

  it("accepts .git, owner/repo and SSH-style inputs for the same repo (no duplicates)", async () => {
    await makeBareRemote(base, "acme", "shop", "php-vulnerable");
    const a = await registry.addGithub("https://github.com/acme/shop.git");
    const b = await registry.addGithub("acme/shop");
    const c = await registry.addGithub("git@github.com:acme/shop.git");
    expect([b.created, c.created]).toEqual([false, false]);
    expect(new Set([a.project.id, b.project.id, c.project.id]).size).toBe(1);
  });

  it("refreshes the clone on rescan so fixed dependencies stop being flagged", async () => {
    const bare = await makeBareRemote(base, "acme", "shop", "node-vulnerable");
    const { project } = await registry.addGithub("https://github.com/acme/shop");
    const [before] = await registry.scan(project.id);
    expect(before.findings.length).toBeGreaterThan(0);

    await pushFixtureUpdate(bare, "node-clean", async (dir) => {
      await fs.cp(path.resolve(__dirname, "../fixtures/node-clean"), dir, { recursive: true });
    });
    const [after] = await registry.scan(project.id);
    expect(after.status).toBe("ok");
    expect(after.findings).toEqual([]);
  });

  it("returns CLONE_FAILED / AUTH_REQUIRED for a repo that cannot be fetched", async () => {
    await expect(registry.addGithub("https://github.com/acme/missing")).rejects.toMatchObject({
      code: expect.stringMatching(/AUTH_REQUIRED|CLONE_FAILED/),
    });
    expect(await registry.list()).toEqual([]);
  });

  it("rejects repos without Node or PHP manifests", async () => {
    const work = await makeTmp("pt-nomanifest-");
    await fs.writeFile(path.join(work, "README.md"), "hi");
    const { execFileSync } = await import("node:child_process");
    const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@e.c", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@e.c" };
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: work, env });
    execFileSync("git", ["add", "."], { cwd: work, env });
    execFileSync("git", ["commit", "-q", "-m", "x"], { cwd: work, env });
    await fs.mkdir(path.join(base, "acme"), { recursive: true });
    execFileSync("git", ["clone", "-q", "--bare", work, path.join(base, "acme", "docs.git")], { env });
    await expect(registry.addGithub("https://github.com/acme/docs")).rejects.toMatchObject({ code: "NO_MANIFESTS" });
    await fs.rm(work, { recursive: true, force: true });
  });

  it("surfaces a refresh failure as an error scan instead of throwing", async () => {
    await makeBareRemote(base, "acme", "shop", "node-vulnerable");
    const { project } = await registry.addGithub("https://github.com/acme/shop");
    await fs.rm(path.join(base, "acme"), { recursive: true });
    const [scan] = await registry.scan(project.id);
    expect(scan.status).toBe("error");
    expect(scan.error?.code).toMatch(/CLONE_FAILED|AUTH_REQUIRED/);
  });

  it("rejects malformed URLs before touching git", async () => {
    await expect(registry.addGithub("https://user:pw@github.com/acme/shop")).rejects.toMatchObject({ code: "INVALID_URL" });
    await expect(registry.addGithub("lol")).rejects.toMatchObject({ code: "INVALID_URL" });
  });
});
