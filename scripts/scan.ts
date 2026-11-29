import path from "node:path";
import { Registry } from "../src/lib/registry";
import type { ProjectRecord } from "../src/lib/types";

const USAGE = `PACKAGE TOOL scan CLI

Usage: npm run scan -- [options] <path-or-github-url>...

Options:
  --all            re-scan every registered project (no targets needed)
  --bulk           treat each local target as a parent folder of projects
  --mock           use bundled mock advisories instead of the live OSV API
  --reset          clear the registry first
  --data-dir DIR   registry location (default ./.data)
  --json           print machine-readable results

Exit code is 2 when any critical/high (update ASAP) finding exists, 1 on errors.`;

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set<string>();
  const targets: string[] = [];
  let dataDir: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--data-dir") dataDir = args[++i];
    else if (a.startsWith("--")) flags.add(a);
    else targets.push(a);
  }
  if (flags.has("--help") || (targets.length === 0 && !flags.has("--all"))) {
    console.log(USAGE);
    process.exit(flags.has("--help") ? 0 : 1);
  }
  if (flags.has("--mock")) process.env.PACKAGE_TOOL_OSV = "mock";

  const registry = new Registry({ dataDir });
  if (flags.has("--reset")) await registry.reset();

  let failed = false;
  for (const t of targets) {
    try {
      if (/^(https?:|ssh:|git@)/.test(t) || /^[\w.-]+\/[\w.-]+$/.test(t) && !t.startsWith(".") && !(await exists(t))) {
        await registry.addGithub(t);
      } else if (flags.has("--bulk")) {
        await registry.addLocalBulk(t);
      } else {
        await registry.addLocal(t);
      }
    } catch (err) {
      failed = true;
      console.error(`Could not add ${t}: ${err instanceof Error ? err.message : err}`);
    }
  }

  const ids = (await registry.list()).map((p) => p.id);
  for (const id of ids) await registry.scan(id);
  const projects = await registry.list();

  if (flags.has("--json")) {
    console.log(JSON.stringify(projects, null, 2));
  } else {
    for (const p of projects) print(p);
  }
  const asap = projects.reduce((n, p) => n + (p.lastScan?.asapCount ?? 0), 0);
  const errors = projects.some((p) => p.lastScan?.status === "error");
  if (!flags.has("--json")) {
    console.log(`\n${projects.length} project(s), ${asap} finding(s) need an update ASAP.`);
  }
  process.exit(failed || errors ? 1 : asap > 0 ? 2 : 0);
}

async function exists(p: string) {
  const { promises: fs } = await import("node:fs");
  return fs.stat(path.resolve(p)).then(() => true, () => false);
}

function print(p: ProjectRecord) {
  const s = p.lastScan;
  console.log(`\n${p.name}  [${p.kind}]  ${p.rootPath}`);
  if (!s) return console.log("  (not scanned)");
  if (s.status === "error") return console.log(`  ERROR ${s.error?.code}: ${s.error?.message}`);
  console.log(`  ${s.resolvedCount}/${s.packageCount} packages matched (${s.mode} OSV)`);
  for (const w of s.warnings) console.log(`  warning: ${w}`);
  for (const f of s.findings) {
    const fix = f.fixedVersion ? `-> ${f.fixedVersion}` : "(no fix listed)";
    console.log(
      `  ${f.urgency === "asap" ? "ASAP " : "     "}${f.severity.padEnd(8)} ${f.packageName}@${f.installedVersion} ${fix}  ${f.osvId}`,
    );
  }
  if (s.findings.length === 0) console.log("  no known vulnerabilities");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
