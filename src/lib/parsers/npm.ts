import type { PackageRef } from "../types";
import { isConcreteVersion, isExactVersionRange } from "../version";

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export type NpmLockKind = "package-lock.json" | "npm-shrinkwrap.json" | "yarn.lock" | "pnpm-lock.yaml";

export const NPM_LOCKFILES: NpmLockKind[] = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
];

interface Declared {
  runtime: Map<string, string>;
  dev: Map<string, string>;
}

function declaredFrom(pkg: PackageJson): Declared {
  const runtime = new Map<string, string>();
  for (const group of [pkg.dependencies, pkg.optionalDependencies]) {
    for (const [k, v] of Object.entries(group ?? {})) runtime.set(k, v);
  }
  const dev = new Map<string, string>();
  for (const [k, v] of Object.entries(pkg.devDependencies ?? {})) {
    if (!runtime.has(k)) dev.set(k, v);
  }
  return { runtime, dev };
}

export function parsePackageJson(text: string): PackageJson {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("package.json must contain a JSON object");
  }
  return parsed as PackageJson;
}

function dedupe(refs: PackageRef[]): PackageRef[] {
  const seen = new Map<string, PackageRef>();
  for (const r of refs) {
    const key = `${r.name}@${r.version ?? "?"}`;
    const prev = seen.get(key);
    if (!prev) seen.set(key, r);
    else {
      prev.direct = prev.direct || r.direct;
      prev.dev = prev.dev && r.dev;
    }
  }
  return [...seen.values()];
}

function fromDeclared(decl: Declared, manifestPath: string): PackageRef[] {
  const out: PackageRef[] = [];
  const push = (name: string, range: string, dev: boolean) => {
    const exact = isExactVersionRange(range);
    out.push({
      ecosystem: "npm",
      name,
      version: exact ? range.replace(/^=?v?/, "") : null,
      range,
      resolution: exact ? "declared-exact" : "unresolved",
      dev,
      direct: true,
      manifestPath,
    });
  };
  for (const [n, r] of decl.runtime) push(n, r, false);
  for (const [n, r] of decl.dev) push(n, r, true);
  return out;
}

interface LockEntry {
  version?: string;
  dev?: boolean;
  link?: boolean;
  dependencies?: Record<string, LockEntry>;
}

function parsePackageLock(text: string, decl: Declared, manifestPath: string): PackageRef[] {
  const lock = JSON.parse(text) as {
    packages?: Record<string, LockEntry>;
    dependencies?: Record<string, LockEntry>;
  };
  const out: PackageRef[] = [];
  const directNames = new Set([...decl.runtime.keys(), ...decl.dev.keys()]);

  const add = (name: string, entry: LockEntry) => {
    if (entry.link || !entry.version || !isConcreteVersion(entry.version)) return;
    out.push({
      ecosystem: "npm",
      name,
      version: entry.version,
      range: decl.runtime.get(name) ?? decl.dev.get(name),
      resolution: "lockfile",
      dev: Boolean(entry.dev) || (decl.dev.has(name) && !decl.runtime.has(name)),
      direct: directNames.has(name),
      manifestPath,
    });
  };

  if (lock.packages) {
    for (const [key, entry] of Object.entries(lock.packages)) {
      if (key === "") continue;
      const idx = key.lastIndexOf("node_modules/");
      if (idx === -1) continue;
      add(key.slice(idx + "node_modules/".length), entry);
    }
  } else if (lock.dependencies) {
    const walk = (deps: Record<string, LockEntry>) => {
      for (const [name, entry] of Object.entries(deps)) {
        add(name, entry);
        if (entry.dependencies) walk(entry.dependencies);
      }
    };
    walk(lock.dependencies);
  }
  return out;
}

function parseYarnLock(text: string, decl: Declared, manifestPath: string): PackageRef[] {
  const out: PackageRef[] = [];
  const directNames = new Set([...decl.runtime.keys(), ...decl.dev.keys()]);
  const blocks = text.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
    if (lines.length < 2 || /^\s/.test(lines[0])) continue;
    const header = lines[0].replace(/:$/, "");
    const first = header.split(",")[0].trim().replace(/^"|"$/g, "");
    const at = first.lastIndexOf("@");
    if (at <= 0) continue;
    const name = first.slice(0, at);
    const versionLine = lines.find((l) => /^\s+version:?\s/.test(l));
    const version = versionLine?.replace(/^\s+version:?\s+/, "").replace(/^"|"$/g, "").trim();
    if (!version || !isConcreteVersion(version)) continue;
    out.push({
      ecosystem: "npm",
      name,
      version,
      range: decl.runtime.get(name) ?? decl.dev.get(name),
      resolution: "lockfile",
      dev: decl.dev.has(name) && !decl.runtime.has(name),
      direct: directNames.has(name),
      manifestPath,
    });
  }
  return out;
}

function parsePnpmLock(text: string, decl: Declared, manifestPath: string): PackageRef[] {
  const out: PackageRef[] = [];
  const directNames = new Set([...decl.runtime.keys(), ...decl.dev.keys()]);
  let inPackages = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      inPackages = /^packages:\s*$/.test(line);
      continue;
    }
    if (!inPackages) continue;
    const m = /^ {2}['"]?\/?((?:@[^/@'"]+\/)?[^@'"/]+)[@/]([0-9][^('":\s]*)/.exec(line);
    if (!m) continue;
    const [, name, version] = m;
    if (!isConcreteVersion(version)) continue;
    out.push({
      ecosystem: "npm",
      name,
      version,
      range: decl.runtime.get(name) ?? decl.dev.get(name),
      resolution: "lockfile",
      dev: decl.dev.has(name) && !decl.runtime.has(name),
      direct: directNames.has(name),
      manifestPath,
    });
  }
  return out;
}

export function parseNpmProject(
  packageJsonText: string,
  manifestPath: string,
  lock?: { kind: NpmLockKind; text: string },
): PackageRef[] {
  const decl = declaredFrom(parsePackageJson(packageJsonText));
  if (lock) {
    let refs: PackageRef[];
    if (lock.kind === "yarn.lock") refs = parseYarnLock(lock.text, decl, manifestPath);
    else if (lock.kind === "pnpm-lock.yaml") refs = parsePnpmLock(lock.text, decl, manifestPath);
    else refs = parsePackageLock(lock.text, decl, manifestPath);
    const resolved = new Set(refs.map((r) => r.name));
    // Direct deps that the lockfile does not mention stay visible as unresolved.
    const missing = fromDeclared(decl, manifestPath).filter((r) => !resolved.has(r.name));
    return dedupe([...refs, ...missing]);
  }
  return dedupe(fromDeclared(decl, manifestPath));
}
