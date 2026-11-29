/**
 * Lenient version comparison good enough for semver (npm) and Composer-style
 * versions. Returns null when a version cannot be parsed (e.g. "dev-master").
 */
interface Parsed {
  nums: number[];
  pre: Array<string | number>;
}

export function parseVersion(input: string): Parsed | null {
  const v = input.trim().replace(/^[=v]+/i, "").split("+")[0];
  const m = /^(\d+(?:\.\d+)*)(?:[-.]?([0-9A-Za-z][0-9A-Za-z.\-]*))?$/.exec(v);
  if (!m) return null;
  const nums = m[1].split(".").map(Number);
  const pre = m[2]
    ? m[2].split(/[.\-]/).filter(Boolean).map((p) => (/^\d+$/.test(p) ? Number(p) : p.toLowerCase()))
    : [];
  return { nums, pre };
}

export function isConcreteVersion(input: string): boolean {
  return parseVersion(input) !== null;
}

function cmpPre(a: Array<string | number>, b: Array<string | number>): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x < y ? -1 : 1;
    if (typeof x === "number") return -1;
    if (typeof y === "number") return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** -1, 0, 1, or null when either side is unparsable. */
export function compareVersions(a: string, b: string): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const x = pa.nums[i] ?? 0;
    const y = pb.nums[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return cmpPre(pa.pre, pb.pre);
}

export function isExactVersionRange(range: string): boolean {
  return /^=?v?\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.\-]+)?$/.test(range.trim());
}
