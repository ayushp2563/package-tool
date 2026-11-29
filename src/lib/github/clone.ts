import type { Env } from "../types";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { AppError } from "../errors";
import { getGithubToken, type RemoteRepo } from "./parse-url";

const execFileAsync = promisify(execFile);

export type GitRunner = (
  args: string[],
  opts: { cwd?: string; env: Env },
) => Promise<{ stdout: string; stderr: string }>;

const defaultRunner: GitRunner = (args, opts) =>
  execFileAsync("git", args, {
    cwd: opts.cwd,
    env: opts.env as NodeJS.ProcessEnv,
    timeout: 120_000,
    maxBuffer: 10 * 1024 * 1024,
  });

export function cloneDirFor(dataDir: string, repo: RemoteRepo): string {
  return path.join(dataDir, "clones", `${repo.host}__${repo.owner}__${repo.repo}`);
}

/**
 * PACKAGE_TOOL_GIT_BASE_URL (e.g. file:///srv/mirror) redirects clones to
 * `<base>/<owner>/<repo>.git`; used by tests and by users with a mirror.
 */
export function resolveCloneUrl(repo: RemoteRepo, env: Env = process.env): string {
  const base = env.PACKAGE_TOOL_GIT_BASE_URL;
  if (base) return `${base.replace(/\/$/, "")}/${repo.owner}/${repo.repo}.git`;
  return `${repo.url}.git`;
}

function redact(text: string, token: string | undefined): string {
  let out = text;
  if (token) out = out.split(token).join("***");
  const basic = token ? Buffer.from(`x-access-token:${token}`).toString("base64") : undefined;
  if (basic) out = out.split(basic).join("***");
  return out.replace(/https?:\/\/[^@\s/]+@/g, "https://***@");
}

function classifyGitFailure(stderr: string, hasToken: boolean): AppError {
  const s = stderr.toLowerCase();
  if (
    s.includes("authentication failed") ||
    s.includes("could not read username") ||
    s.includes("terminal prompts disabled") ||
    s.includes("repository not found") ||
    s.includes("403") ||
    s.includes("invalid credentials")
  ) {
    return new AppError(
      "AUTH_REQUIRED",
      hasToken
        ? "Git rejected the configured token or the repository does not exist. Check that the token can read this repository."
        : "Repository not found or private. Set GITHUB_TOKEN or PACKAGE_TOOL_GITHUB_TOKEN to a token with read access and try again.",
      401,
    );
  }
  return new AppError("CLONE_FAILED", `git failed: ${stderr.trim().split("\n").slice(-2).join(" ")}`, 502);
}

export interface CloneOptions {
  dataDir: string;
  env?: Env;
  run?: GitRunner;
}

/** Shallow-clone, or fast-forward an existing clone. Returns the checkout path. */
export async function ensureClone(repo: RemoteRepo, opts: CloneOptions): Promise<string> {
  const env = opts.env ?? process.env;
  const run = opts.run ?? defaultRunner;
  const token = getGithubToken(env);
  const dir = cloneDirFor(opts.dataDir, repo);
  const gitEnv: Env = { ...env, GIT_TERMINAL_PROMPT: "0" };
  // Pass the token through git config env vars so it never lands in argv,
  // .git/config or the registry.
  if (token && repo.host === "github.com" && !env.PACKAGE_TOOL_GIT_BASE_URL) {
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    gitEnv.GIT_CONFIG_COUNT = "1";
    gitEnv.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    gitEnv.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basic}`;
  }

  const exists = await fs
    .stat(path.join(dir, ".git"))
    .then(() => true)
    .catch(() => false);

  try {
    if (exists) {
      await run(["fetch", "--depth", "1", "origin", "HEAD"], { cwd: dir, env: gitEnv });
      await run(["reset", "--hard", "FETCH_HEAD"], { cwd: dir, env: gitEnv });
    } else {
      await fs.mkdir(path.dirname(dir), { recursive: true });
      await fs.rm(dir, { recursive: true, force: true });
      await run(["clone", "--depth", "1", "--quiet", "--", resolveCloneUrl(repo, env), dir], {
        env: gitEnv,
      });
    }
  } catch (err) {
    const e = err as { stderr?: string; message?: string; code?: string };
    if (e.code === "ENOENT") {
      throw new AppError("GIT_MISSING", "git is not installed or not on PATH", 500);
    }
    throw classifyGitFailure(redact(e.stderr || e.message || "", token), Boolean(token));
  }
  return dir;
}
