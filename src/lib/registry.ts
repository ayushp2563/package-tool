import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Env, ProjectRecord, ScanResult } from "./types";
import { AppError } from "./errors";
import { ensureClone, type GitRunner } from "./github/clone";
import { parseRepoUrl } from "./github/parse-url";
import { createOsvClient, type OsvClient } from "./osv/client";
import { discoverManifests } from "./scan/discover";
import { failedScan, scanProject } from "./scan/run-scan";

interface RegistryFile {
  version: 1;
  projects: ProjectRecord[];
}

export interface RegistryOptions {
  dataDir?: string;
  /** Base for relative local paths. Defaults to PACKAGE_TOOL_WORKSPACE or cwd. */
  workspaceDir?: string;
  env?: Env;
  gitRunner?: GitRunner;
  osv?: OsvClient;
}

export class Registry {
  readonly dataDir: string;
  private readonly workspaceDir: string;
  private readonly env: Env;
  private readonly gitRunner?: GitRunner;
  private readonly osv?: OsvClient;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(opts: RegistryOptions = {}) {
    this.env = opts.env ?? process.env;
    this.dataDir = path.resolve(/*turbopackIgnore: true*/ opts.dataDir ?? this.env.PACKAGE_TOOL_DATA_DIR ?? path.join(process.cwd(), ".data"));
    this.workspaceDir = path.resolve(/*turbopackIgnore: true*/ opts.workspaceDir ?? this.env.PACKAGE_TOOL_WORKSPACE ?? process.cwd());
    this.gitRunner = opts.gitRunner;
    this.osv = opts.osv;
  }

  private get file(): string {
    return path.join(this.dataDir, "registry.json");
  }

  /** Serialises read-modify-write cycles within this process. */
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<RegistryFile> {
    try {
      const parsed = JSON.parse(await fs.readFile(this.file, "utf8")) as RegistryFile;
      if (!Array.isArray(parsed.projects)) throw new Error("bad shape");
      return parsed;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, projects: [] };
      throw new AppError(
        "REGISTRY_CORRUPT",
        `Could not read ${this.file}. Fix or delete it to start fresh.`,
        500,
      );
    }
  }

  private async write(data: RegistryFile): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.rename(tmp, this.file);
  }

  async list(): Promise<ProjectRecord[]> {
    const { projects } = await this.read();
    return projects;
  }

  async get(id: string): Promise<ProjectRecord | undefined> {
    return (await this.list()).find((p) => p.id === id);
  }

  resolveLocalPath(input: string): string {
    const trimmed = input.trim();
    if (!trimmed) throw new AppError("INVALID_PATH", "Path is empty");
    if (trimmed.includes("\0")) throw new AppError("INVALID_PATH", "Path contains invalid characters");
    const expanded = trimmed === "~" || trimmed.startsWith("~/") ? path.join(os.homedir(), trimmed.slice(1)) : trimmed;
    return path.resolve(this.workspaceDir, expanded);
  }

  private async insert(project: ProjectRecord): Promise<{ project: ProjectRecord; created: boolean }> {
    return this.locked(async () => {
      const data = await this.read();
      const existing = data.projects.find((p) => p.id === project.id);
      if (existing) return { project: existing, created: false };
      data.projects.push(project);
      await this.write(data);
      return { project, created: true };
    });
  }

  async addLocal(input: string): Promise<{ project: ProjectRecord; created: boolean }> {
    const root = await fs.realpath(this.resolveLocalPath(input)).catch(() => {
      throw new AppError("PATH_NOT_FOUND", `Folder not found: ${input}`, 404);
    });
    const stat = await fs.stat(root);
    if (!stat.isDirectory()) throw new AppError("NOT_A_DIRECTORY", `Not a folder: ${input}`);
    const manifests = await discoverManifests(root);
    if (manifests.length === 0) {
      throw new AppError(
        "NO_MANIFESTS",
        "No package.json or composer.json found in this folder (searched up to 4 levels deep)",
      );
    }
    const project: ProjectRecord = {
      id: idFor("local", root),
      name: path.basename(root) || root,
      kind: "local",
      rootPath: root,
      addedAt: new Date().toISOString(),
    };
    return this.insert(project);
  }

  /** Register every immediate child folder of `parent` that contains a manifest. */
  async addLocalBulk(
    parent: string,
  ): Promise<{ added: ProjectRecord[]; existing: ProjectRecord[]; skipped: string[] }> {
    const root = await fs.realpath(this.resolveLocalPath(parent)).catch(() => {
      throw new AppError("PATH_NOT_FOUND", `Folder not found: ${parent}`, 404);
    });
    const entries = await fs.readdir(root, { withFileTypes: true });
    const added: ProjectRecord[] = [];
    const existing: ProjectRecord[] = [];
    const skipped: string[] = [];
    for (const e of entries.filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules")) {
      try {
        const res = await this.addLocal(path.join(root, e.name));
        (res.created ? added : existing).push(res.project);
      } catch (err) {
        if (err instanceof AppError && err.code === "NO_MANIFESTS") skipped.push(e.name);
        else throw err;
      }
    }
    if (added.length + existing.length === 0) {
      throw new AppError("NO_MANIFESTS", "No sub-folders with a package.json or composer.json were found");
    }
    return { added, existing, skipped };
  }

  async addGithub(urlInput: string): Promise<{ project: ProjectRecord; created: boolean }> {
    const repo = parseRepoUrl(urlInput);
    const rootPath = await ensureClone(repo, { dataDir: this.dataDir, env: this.env, run: this.gitRunner });
    const manifests = await discoverManifests(rootPath);
    if (manifests.length === 0) {
      throw new AppError("NO_MANIFESTS", `${repo.owner}/${repo.repo} has no package.json or composer.json`);
    }
    const project: ProjectRecord = {
      id: idFor("github", `${repo.host}/${repo.owner}/${repo.repo}`.toLowerCase()),
      name: `${repo.owner}/${repo.repo}`,
      kind: "github",
      rootPath,
      source: { url: repo.url, owner: repo.owner, repo: repo.repo, host: repo.host },
      addedAt: new Date().toISOString(),
    };
    return this.insert(project);
  }

  async remove(id: string): Promise<boolean> {
    return this.locked(async () => {
      const data = await this.read();
      const next = data.projects.filter((p) => p.id !== id);
      if (next.length === data.projects.length) return false;
      await this.write({ ...data, projects: next });
      return true;
    });
  }

  async reset(): Promise<void> {
    await this.locked(() => this.write({ version: 1, projects: [] }));
  }

  private async saveScan(scan: ScanResult): Promise<void> {
    await this.locked(async () => {
      const data = await this.read();
      const p = data.projects.find((x) => x.id === scan.projectId);
      if (p) {
        p.lastScan = scan;
        await this.write(data);
      }
    });
  }

  /** Scan one project (or all when `id` is omitted). GitHub projects are refreshed first. */
  async scan(id?: string): Promise<ScanResult[]> {
    const projects = id ? [await this.get(id)] : await this.list();
    if (id && !projects[0]) throw new AppError("NOT_FOUND", "Project not found", 404);
    const results: ScanResult[] = [];
    for (const project of projects as ProjectRecord[]) {
      let refreshError: AppError | undefined;
      if (project.kind === "github" && project.source) {
        try {
          await ensureClone(
            { ...project.source },
            { dataDir: this.dataDir, env: this.env, run: this.gitRunner },
          );
        } catch (err) {
          refreshError = err instanceof AppError ? err : new AppError("CLONE_FAILED", String(err), 502);
        }
      }
      const scan = refreshError
        ? failedScan(project.id, (this.osv ?? createOsvClient()).mode, refreshError)
        : await scanProject(project, { osv: this.osv });
      await this.saveScan(scan);
      results.push(scan);
    }
    return results;
  }
}

function idFor(kind: string, key: string): string {
  return createHash("sha1").update(`${kind}:${key}`).digest("hex").slice(0, 10);
}

let singleton: Registry | undefined;
export function getRegistry(): Registry {
  singleton ??= new Registry();
  return singleton;
}
