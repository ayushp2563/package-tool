import type { PackageRef } from "../types";
import { isConcreteVersion, isExactVersionRange } from "../version";

interface ComposerJson {
  require?: Record<string, string>;
  "require-dev"?: Record<string, string>;
}

interface ComposerLock {
  packages?: Array<{ name: string; version: string }>;
  "packages-dev"?: Array<{ name: string; version: string }>;
}

const PLATFORM = /^(php(-64bit|-ipv6|-zts|-debug)?|hhvm|ext-.+|lib-.+|composer(-plugin-api|-runtime-api)?)$/i;

export function isPlatformPackage(name: string): boolean {
  return PLATFORM.test(name);
}

function asObject<T>(text: string, label: string): T {
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label} must contain a JSON object`);
  }
  return parsed as T;
}

export function parseComposerProject(
  composerJsonText: string,
  manifestPath: string,
  lockText?: string,
): PackageRef[] {
  const manifest = asObject<ComposerJson>(composerJsonText, "composer.json");
  const lower = (o: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const require = lower(manifest.require);
  const requireDev = lower(manifest["require-dev"]);
  const direct = new Set([...Object.keys(require), ...Object.keys(requireDev)]);
  const out: PackageRef[] = [];
  const seen = new Set<string>();

  if (lockText) {
    const lock = asObject<ComposerLock>(lockText, "composer.lock");
    const add = (list: ComposerLock["packages"], dev: boolean) => {
      for (const p of list ?? []) {
        if (!p?.name || isPlatformPackage(p.name)) continue;
        const lname = p.name.toLowerCase();
        const version = (p.version ?? "").replace(/^v/i, "");
        if (!isConcreteVersion(version)) continue;
        const key = `${p.name}@${version}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          ecosystem: "Packagist",
          name: lname,
          version,
          range: require[lname] ?? requireDev[lname],
          resolution: "lockfile",
          dev,
          direct: direct.has(lname),
          manifestPath,
        });
      }
    };
    add(lock.packages, false);
    add(lock["packages-dev"], true);
  }

  const lockedNames = new Set(out.map((r) => r.name));
  const declared = (group: Record<string, string>, dev: boolean) => {
    for (const [name, range] of Object.entries(group)) {
      if (isPlatformPackage(name) || lockedNames.has(name)) continue;
      const exact = isExactVersionRange(range);
      out.push({
        ecosystem: "Packagist",
        name: name.toLowerCase(),
        version: exact ? range.replace(/^=?v?/, "") : null,
        range,
        resolution: exact ? "declared-exact" : "unresolved",
        dev,
        direct: true,
        manifestPath,
      });
    }
  };
  declared(require, false);
  declared(requireDev, true);
  return out;
}
