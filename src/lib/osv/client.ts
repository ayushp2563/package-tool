import type { Ecosystem, OsvVuln } from "../types";
import { AppError } from "../errors";
import { createMockOsvClient } from "./mock";

export interface OsvQuery {
  ecosystem: Ecosystem;
  name: string;
  version: string;
}

export interface OsvClient {
  readonly mode: "mock" | "live";
  /** Returns vulnerabilities per query, index-aligned with `queries`. */
  query(queries: OsvQuery[]): Promise<OsvVuln[][]>;
}

export interface LiveClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retries?: number;
  concurrency?: number;
}

const DEFAULT_BASE = "https://api.osv.dev";
const BATCH_SIZE = 500;

export function createLiveOsvClient(opts: LiveClientOptions = {}): OsvClient {
  const base = (opts.baseUrl ?? process.env.PACKAGE_TOOL_OSV_URL ?? DEFAULT_BASE).replace(/\/$/, "");
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const retries = opts.retries ?? 2;
  const concurrency = opts.concurrency ?? 8;
  const vulnCache = new Map<string, OsvVuln>();

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await doFetch(`${base}${path}`, {
          ...init,
          headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) return (await res.json()) as T;
        const retryable = res.status === 429 || res.status >= 500;
        lastErr = new Error(`OSV responded ${res.status}`);
        if (!retryable) break;
      } catch (err) {
        lastErr = err;
      }
      if (attempt < retries) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
    }
    throw new AppError(
      "OSV_UNAVAILABLE",
      `Could not reach OSV (${base}): ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`,
      502,
    );
  }

  async function fetchVuln(id: string): Promise<OsvVuln> {
    const cached = vulnCache.get(id);
    if (cached) return cached;
    const vuln = await request<OsvVuln>(`/v1/vulns/${encodeURIComponent(id)}`);
    vulnCache.set(id, vuln);
    return vuln;
  }

  async function mapLimited<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    });
    await Promise.all(workers);
    return results;
  }

  return {
    mode: "live",
    async query(queries) {
      const idsPerQuery: string[][] = queries.map(() => []);
      for (let start = 0; start < queries.length; start += BATCH_SIZE) {
        const slice = queries.slice(start, start + BATCH_SIZE);
        const body = {
          queries: slice.map((q) => ({
            package: { name: q.name, ecosystem: q.ecosystem },
            version: q.version,
          })),
        };
        const res = await request<{ results: Array<{ vulns?: Array<{ id: string }> }> }>(
          "/v1/querybatch",
          { method: "POST", body: JSON.stringify(body) },
        );
        if (!Array.isArray(res.results) || res.results.length !== slice.length) {
          throw new AppError("OSV_BAD_RESPONSE", "OSV returned an unexpected batch response", 502);
        }
        res.results.forEach((r, i) => {
          idsPerQuery[start + i] = (r.vulns ?? []).map((v) => v.id);
        });
      }
      const uniqueIds = [...new Set(idsPerQuery.flat())];
      await mapLimited(uniqueIds, fetchVuln);
      return idsPerQuery.map((ids) => ids.map((id) => vulnCache.get(id) as OsvVuln));
    },
  };
}

export function createOsvClient(): OsvClient {
  return process.env.PACKAGE_TOOL_OSV === "mock" ? createMockOsvClient() : createLiveOsvClient();
}
