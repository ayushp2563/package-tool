# PACKAGE TOOL

One dashboard for the dependency risk across **all** of your Node and PHP projects.

Register local folders or GitHub repositories, scan their lockfiles against the
[OSV](https://osv.dev) vulnerability database (npm and Packagist), and see which packages need an
**update ASAP** across the whole portfolio.

- **Node**: `package.json` + `package-lock.json` / `npm-shrinkwrap.json` / `yarn.lock` / `pnpm-lock.yaml`
- **PHP**: `composer.json` + `composer.lock`
- **Registration**: local path, parent folder (bulk), or GitHub URL (private repos via a token)
- **Data**: OSV only, no API keys. A built-in mock mode runs fully offline for tests and demos.

Stack: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Vitest.

## Run it on your laptop

Requirements: Node.js 20.9+ (22 recommended), npm, and `git` (only needed for GitHub URLs).

```bash
git clone <this repository's clone URL> package-tool
cd package-tool
npm install
npm run dev
```

Open <http://127.0.0.1:47831>. The server only listens on loopback, because the app can read any
folder on your machine you point it at.

1. Under **Add projects** paste an absolute path (`/home/you/code/my-app`), a relative path, or use
   **Parent folder** to add every sub-folder that has a manifest.
2. Or use the **GitHub URL** tab (`https://github.com/owner/repo`). The repo is shallow-cloned into
   `.data/clones/` and refreshed on every rescan.
3. Each new project is scanned immediately. Use **Scan all** or a project's **Rescan** to refresh.

The red **Update ASAP** banner lists every package with a critical or high advisory and the
lowest version that clears it. Medium and unknown severities are marked "soon", low is "routine".

### Try it without network (demo data)

```bash
npm run scan:fixtures   # registers fixtures/* and scans them with mock advisories
npm run dev:demo        # same UI, mock mode, reads .data/demo
```

### Private GitHub repositories

Set a token with read access to the repository before starting the server:

```bash
export GITHUB_TOKEN=ghp_...                 # or
export PACKAGE_TOOL_GITHUB_TOKEN=ghp_...    # takes precedence
npm run dev
```

The token is handed to `git` through environment config only: it is never written to the registry,
`.git/config`, command-line arguments or error messages. Without a token, a private or missing repo
fails with an `AUTH_REQUIRED` message that tells you what to set.

## Scan from the command line

```bash
npm run scan -- ./fixtures/node-vulnerable ./fixtures/php-vulnerable --mock
npm run scan -- --bulk ~/code                  # every project folder under ~/code
npm run scan -- https://github.com/owner/repo  # clone + scan
npm run scan -- --all                          # re-scan everything already registered
npm run scan -- --json --all                   # machine-readable output
```

Exit codes: `0` clean, `2` at least one critical/high finding (handy for CI), `1` errors.
The CLI shares the registry with the web app (`.data/registry.json`) unless you pass `--data-dir`.

## HTTP API

| Method | Path | Body | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/projects` | | registered projects with last scan |
| `POST` | `/api/projects` | `{"kind":"local","path":"..."}` (+ `"bulk":true`) or `{"kind":"github","url":"..."}` | register |
| `DELETE` | `/api/projects/:id` | | unregister |
| `POST` | `/api/scan` | `{}` or `{"projectId":"..."}` | scan all or one |
| `GET` | `/api/findings` | | portfolio summary + flat findings |
| `GET` | `/api/health` | | OSV mode, whether a GitHub token is configured |

Errors are `{ "error": { "code": "...", "message": "..." } }` with a matching HTTP status.

## Test

```bash
npm test                # unit + integration, mock OSV, no network (Vitest)
npm run typecheck       # tsc --noEmit
npm run lint
npm run test:live       # opt-in smoke test against the real api.osv.dev
npx vitest run --coverage
```

The default suite is hermetic:

- parsers (npm lockfile v1/v3, yarn, pnpm; composer), version/CVSS maths, OSV mapping
- the OSV HTTP client against a local fake OSV server (batching, retries, outage handling)
- GitHub registration against real `git clone`/`fetch` of local bare repos (via `PACKAGE_TOOL_GIT_BASE_URL`)
- register -> scan -> findings on `fixtures/` (vulnerable Node and PHP projects, unresolved ranges, monorepos)
- the Next.js route handlers called with real `Request` objects

`fixtures/` holds the sample projects; see `fixtures/README.md`.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PACKAGE_TOOL_OSV` | `live` | `mock` uses bundled advisories (`src/lib/osv/mock.ts`) and never touches the network |
| `PACKAGE_TOOL_OSV_URL` | `https://api.osv.dev` | OSV-compatible endpoint |
| `PACKAGE_TOOL_DATA_DIR` | `./.data` | registry (`registry.json`) and clones |
| `PACKAGE_TOOL_WORKSPACE` | current dir | base for relative local paths |
| `GITHUB_TOKEN` / `PACKAGE_TOOL_GITHUB_TOKEN` | unset | read token for private GitHub repos |
| `PACKAGE_TOOL_GIT_BASE_URL` | unset | clone `<base>/<owner>/<repo>.git` instead of GitHub (mirrors, tests) |

## How matching works

1. Find manifests (up to 4 folders deep; `node_modules`, `vendor`, `.git`, build output are skipped).
2. Prefer lockfile versions. Without a lockfile, exact pins (`"1.2.3"`) are checked and ranges
   (`^1.2.0`) are listed as **unresolved** with a prompt to commit a lockfile.
3. Query OSV `querybatch` for every resolved `ecosystem/name/version`, then fetch each advisory once.
4. Severity comes from the CVSS v3 vector when present (computed locally), else the advisory's own
   label. The fix version is the lowest `fixed` event above the installed version.

## Limits

- Scans only dependencies recorded in manifests/lockfiles, not installed `node_modules`/`vendor`.
- CVSS v4-only advisories without a severity label show as `unknown` ("soon").
- Single-user local tool: no auth, no multi-tenant storage, no auto-PRs.
