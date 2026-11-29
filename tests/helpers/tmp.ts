import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export const REPO_ROOT = path.resolve(__dirname, "../..");
export const FIXTURES = path.join(REPO_ROOT, "fixtures");

export async function makeTmp(prefix = "pt-test-"): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function copyFixture(name: string, dest: string): Promise<string> {
  await fs.cp(path.join(FIXTURES, name), dest, { recursive: true });
  return dest;
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

/**
 * Builds <base>/<owner>/<repo>.git as a bare repo seeded from a fixture, so the
 * real `git clone` path can be exercised offline via PACKAGE_TOOL_GIT_BASE_URL.
 */
export async function makeBareRemote(base: string, owner: string, repo: string, fixture: string): Promise<string> {
  const work = await makeTmp("pt-work-");
  await copyFixture(fixture, work);
  const run = (args: string[], cwd = work) => execFileSync("git", args, { cwd, env: GIT_ENV, stdio: "pipe" });
  run(["init", "-q", "-b", "main"]);
  run(["add", "."]);
  run(["commit", "-q", "-m", "fixture"]);
  const bare = path.join(base, owner, `${repo}.git`);
  await fs.mkdir(path.dirname(bare), { recursive: true });
  execFileSync("git", ["clone", "-q", "--bare", work, bare], { env: GIT_ENV, stdio: "pipe" });
  return bare;
}

export async function pushFixtureUpdate(bare: string, fixture: string, edit: (dir: string) => Promise<void>) {
  const work = await makeTmp("pt-upd-");
  execFileSync("git", ["clone", "-q", bare, work], { env: GIT_ENV, stdio: "pipe" });
  await edit(work);
  const run = (args: string[]) => execFileSync("git", args, { cwd: work, env: GIT_ENV, stdio: "pipe" });
  run(["add", "-A"]);
  run(["commit", "-q", "-m", `update ${fixture}`]);
  run(["push", "-q", "origin", "HEAD"]);
}
