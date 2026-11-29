import type { Env } from "../types";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cloneDirFor, ensureClone, resolveCloneUrl, type GitRunner } from "./clone";
import { parseRepoUrl } from "./parse-url";

const repo = parseRepoUrl("https://github.com/acme/widgets");

describe("resolveCloneUrl", () => {
  it("uses the public https URL by default and a mirror base when configured", () => {
    expect(resolveCloneUrl(repo, {})).toBe("https://github.com/acme/widgets.git");
    expect(resolveCloneUrl(repo, { PACKAGE_TOOL_GIT_BASE_URL: "file:///srv/m/" })).toBe("file:///srv/m/acme/widgets.git");
  });
});

describe("ensureClone (stubbed git)", () => {
  const dirs: string[] = [];
  afterAll(async () => {
    await Promise.all(dirs.map((d) => fs.rm(d, { recursive: true, force: true })));
  });

  async function tmp() {
    const d = await fs.mkdtemp(path.join((await import("node:os")).tmpdir(), "pt-clone-"));
    dirs.push(d);
    return d;
  }

  it("passes the token via env config, never argv", async () => {
    const dataDir = await tmp();
    const calls: Array<{ args: string[]; env: Env }> = [];
    const run: GitRunner = async (args, opts) => {
      calls.push({ args, env: opts.env });
      await fs.mkdir(path.join(cloneDirFor(dataDir, repo), ".git"), { recursive: true });
      return { stdout: "", stderr: "" };
    };
    const dir = await ensureClone(repo, { dataDir, env: { GITHUB_TOKEN: "ghp_secret123" }, run });
    expect(dir).toBe(cloneDirFor(dataDir, repo));
    expect(calls[0].args.slice(0, 3)).toEqual(["clone", "--depth", "1"]);
    expect(calls[0].args.join(" ")).not.toContain("ghp_secret123");
    expect(calls[0].args).toContain("--");
    expect(calls[0].env.GIT_CONFIG_VALUE_0).toContain(Buffer.from("x-access-token:ghp_secret123").toString("base64"));
    expect(calls[0].env.GIT_TERMINAL_PROMPT).toBe("0");

    await ensureClone(repo, { dataDir, env: {}, run });
    expect(calls[1].args[0]).toBe("fetch");
    expect(calls[2].args).toEqual(["reset", "--hard", "FETCH_HEAD"]);
    expect(calls[1].env.GIT_CONFIG_VALUE_0).toBeUndefined();
  });

  it("prefers PACKAGE_TOOL_GITHUB_TOKEN", async () => {
    const dataDir = await tmp();
    let env: Env = {};
    await ensureClone(repo, {
      dataDir,
      env: { PACKAGE_TOOL_GITHUB_TOKEN: "pt-token", GITHUB_TOKEN: "other" },
      run: async (_a, o) => {
        env = o.env;
        return { stdout: "", stderr: "" };
      },
    });
    expect(env.GIT_CONFIG_VALUE_0).toContain(Buffer.from("x-access-token:pt-token").toString("base64"));
  });

  it("reports AUTH_REQUIRED with guidance when no token is set", async () => {
    const run: GitRunner = async () => {
      throw Object.assign(new Error("fail"), {
        stderr: "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      });
    };
    await expect(ensureClone(repo, { dataDir: await tmp(), env: {}, run })).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: expect.stringContaining("GITHUB_TOKEN"),
    });
  });

  it("mentions the token was rejected, without leaking it", async () => {
    const run: GitRunner = async () => {
      throw Object.assign(new Error("fail"), {
        stderr: "remote: Invalid credentials ghp_leaky\nfatal: Authentication failed for 'https://github.com/acme/widgets.git/'",
      });
    };
    const err = await ensureClone(repo, { dataDir: await tmp(), env: { GITHUB_TOKEN: "ghp_leaky" }, run }).catch((e) => e);
    expect(err.code).toBe("AUTH_REQUIRED");
    expect(err.message).not.toContain("ghp_leaky");
    expect(err.message).toContain("rejected");
  });

  it("maps other failures and a missing git binary", async () => {
    const dataDir = await tmp();
    await expect(
      ensureClone(repo, {
        dataDir,
        env: {},
        run: async () => {
          throw Object.assign(new Error("x"), { stderr: "fatal: unable to access: Could not resolve host" });
        },
      }),
    ).rejects.toMatchObject({ code: "CLONE_FAILED" });
    await expect(
      ensureClone(repo, {
        dataDir,
        env: {},
        run: async () => {
          throw Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" });
        },
      }),
    ).rejects.toMatchObject({ code: "GIT_MISSING" });
  });
});
