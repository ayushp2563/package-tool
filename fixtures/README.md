# fixtures

Tiny projects used by the test-suite and by `npm run scan:fixtures`.
Lockfiles are hand-written (nothing is installable) and pin versions that are
affected by the advisories in `src/lib/osv/mock.ts`.

| Folder | Purpose |
| --- | --- |
| `node-vulnerable` | npm lockfile v3 with lodash 4.17.15, minimist 1.2.0 and a dev-only package |
| `node-clean` | npm lockfile with patched versions only |
| `node-no-lockfile` | declared ranges (unresolved) plus one exact pin |
| `php-vulnerable` | composer.lock with guzzle 6.5.4 and symfony/http-kernel 4.4.10 |
| `php-no-lockfile` | composer.json only (unresolved + one exact pin) |
