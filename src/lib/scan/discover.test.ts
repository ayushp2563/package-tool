import { promises as fs } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { makeTmp } from "../../../tests/helpers/tmp";
import { discoverManifests } from "./discover";

const roots: string[] = [];
afterAll(() => Promise.all(roots.map((r) => fs.rm(r, { recursive: true, force: true }))));

async function tree(files: Record<string, string>) {
  const root = await makeTmp();
  roots.push(root);
  for (const [f, c] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, f)), { recursive: true });
    await fs.writeFile(path.join(root, f), c);
  }
  return root;
}

describe("discoverManifests", () => {
  it("finds root and nested manifests with their lockfiles, ignoring vendored dirs", async () => {
    const root = await tree({
      "package.json": "{}",
      "yarn.lock": "",
      "composer.json": "{}",
      "apps/web/package.json": "{}",
      "apps/web/package-lock.json": "{}",
      "node_modules/dep/package.json": "{}",
      "vendor/pkg/composer.json": "{}",
      ".git/x/package.json": "{}",
    });
    const found = await discoverManifests(root);
    expect(found.map((m) => [m.ecosystem, m.path, m.lockfile])).toEqual([
      ["Packagist", "composer.json", null],
      ["npm", "package.json", "yarn.lock"],
      ["npm", "apps/web/package.json", "apps/web/package-lock.json"],
    ].sort((a, b) => String(a[1]).localeCompare(String(b[1]))));
  });

  it("returns an empty list for folders without manifests or that do not exist", async () => {
    expect(await discoverManifests(await tree({ "README.md": "hi" }))).toEqual([]);
    expect(await discoverManifests("/definitely/not/here")).toEqual([]);
  });

  it("does not descend deeper than 4 levels", async () => {
    const root = await tree({ "a/b/c/d/e/package.json": "{}", "a/b/c/d/package.json": "{}" });
    expect((await discoverManifests(root)).map((m) => m.path)).toEqual(["a/b/c/d/package.json"]);
  });
});
