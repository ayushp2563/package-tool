import type { Env } from "../types";
import { AppError } from "../errors";

export interface RemoteRepo {
  host: string;
  owner: string;
  repo: string;
  /** Canonical https URL without credentials or .git. */
  url: string;
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Accepts https://host/owner/repo(.git), git@host:owner/repo(.git),
 * ssh://git@host/owner/repo and bare "owner/repo" (GitHub). Credentials in
 * URLs are rejected so tokens never end up in the registry.
 */
export function parseRepoUrl(input: string): RemoteRepo {
  const raw = input.trim();
  if (!raw) throw new AppError("INVALID_URL", "Repository URL is empty");
  let host: string;
  let path: string;

  const scp = /^[\w.-]+@([\w.-]+):(.+)$/.exec(raw);
  if (scp) {
    host = scp[1];
    path = scp[2];
  } else if (/^[\w.-]+\/[\w.-]+$/.test(raw) && !raw.includes("://")) {
    host = "github.com";
    path = raw;
  } else {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new AppError("INVALID_URL", `Not a repository URL: ${raw.slice(0, 80)}`);
    }
    if (!["https:", "http:", "ssh:", "git:"].includes(u.protocol)) {
      throw new AppError("INVALID_URL", `Unsupported URL scheme: ${u.protocol}`);
    }
    if (u.password || (u.username && u.protocol.startsWith("http"))) {
      throw new AppError(
        "INVALID_URL",
        "Do not put credentials in the URL; set GITHUB_TOKEN or PACKAGE_TOOL_GITHUB_TOKEN instead",
      );
    }
    host = u.hostname;
    path = u.pathname;
  }

  const parts = path.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "").split("/");
  if (parts.length < 2) throw new AppError("INVALID_URL", "URL must look like https://github.com/owner/repo");
  const [owner, repo] = parts;
  if (!SEGMENT.test(owner) || !SEGMENT.test(repo)) {
    throw new AppError("INVALID_URL", "Owner or repository name contains unsupported characters");
  }
  if (!/^[A-Za-z0-9.-]+$/.test(host)) throw new AppError("INVALID_URL", "Invalid host in URL");
  return { host: host.toLowerCase(), owner, repo, url: `https://${host.toLowerCase()}/${owner}/${repo}` };
}

export function getGithubToken(env: Env = process.env): string | undefined {
  return env.PACKAGE_TOOL_GITHUB_TOKEN || env.GITHUB_TOKEN || undefined;
}
