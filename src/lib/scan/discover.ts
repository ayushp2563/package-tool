import { promises as fs } from "node:fs";
import path from "node:path";
import type { ManifestInfo } from "../types";
import { NPM_LOCKFILES } from "../parsers/npm";

const SKIP_DIRS = new Set([
  "node_modules",
  "vendor",
  ".git",
  ".next",
  ".data",
  "dist",
  "build",
  "coverage",
  ".cache",
  ".turbo",
]);

const MAX_DEPTH = 4;

export interface DiscoveredManifest extends ManifestInfo {
  dir: string;
}

export async function discoverManifests(root: string): Promise<DiscoveredManifest[]> {
  const found: DiscoveredManifest[] = [];

  async function walk(dir: string, depth: number) {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const names = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
    const rel = (f: string) => path.relative(root, path.join(dir, f)).split(path.sep).join("/");

    if (names.has("package.json")) {
      const lock = NPM_LOCKFILES.find((l) => names.has(l)) ?? null;
      found.push({
        ecosystem: "npm",
        dir,
        path: rel("package.json"),
        lockfile: lock ? rel(lock) : null,
      });
    }
    if (names.has("composer.json")) {
      found.push({
        ecosystem: "Packagist",
        dir,
        path: rel("composer.json"),
        lockfile: names.has("composer.lock") ? rel("composer.lock") : null,
      });
    }
    if (depth >= MAX_DEPTH) return;
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name) || e.name.startsWith(".")) continue;
      await walk(path.join(dir, e.name), depth + 1);
    }
  }

  await walk(root, 0);
  return found.sort((a, b) => a.path.localeCompare(b.path));
}
