import { describe, expect, it } from "vitest";
import { isPlatformPackage, parseComposerProject } from "./composer";

const manifest = JSON.stringify({
  require: { php: ">=7.4", "ext-json": "*", "Guzzlehttp/Guzzle": "^6.5", "monolog/monolog": "2.9.1" },
  "require-dev": { "phpunit/phpunit": "^9.5" },
});

describe("parseComposerProject", () => {
  it("uses composer.lock versions, strips v prefixes and skips platform packages", () => {
    const lock = JSON.stringify({
      packages: [
        { name: "guzzlehttp/guzzle", version: "6.5.4" },
        { name: "symfony/http-kernel", version: "v4.4.10" },
        { name: "weird/dev", version: "dev-master" },
      ],
      "packages-dev": [{ name: "phpunit/phpunit", version: "9.5.28" }],
    });
    const refs = parseComposerProject(manifest, "composer.json", lock);
    const byName = Object.fromEntries(refs.map((r) => [r.name, r]));
    expect(byName["guzzlehttp/guzzle"]).toMatchObject({ version: "6.5.4", direct: true, dev: false, ecosystem: "Packagist" });
    expect(byName["symfony/http-kernel"]).toMatchObject({ version: "4.4.10", direct: false });
    expect(byName["phpunit/phpunit"]).toMatchObject({ dev: true, direct: true });
    expect(byName["weird/dev"]).toBeUndefined();
    expect(byName.php).toBeUndefined();
    expect(byName["ext-json"]).toBeUndefined();
    // declared-only requirement the lock does not mention
    expect(byName["monolog/monolog"]).toMatchObject({ version: "2.9.1", resolution: "declared-exact" });
  });

  it("returns unresolved ranges without a lockfile", () => {
    const refs = parseComposerProject(manifest, "composer.json");
    const g = refs.find((r) => r.name === "guzzlehttp/guzzle");
    expect(g).toMatchObject({ version: null, range: "^6.5", resolution: "unresolved" });
    expect(refs.some((r) => r.name === "php")).toBe(false);
  });

  it("recognises platform packages", () => {
    for (const n of ["php", "php-64bit", "ext-mbstring", "lib-curl", "composer-plugin-api"]) {
      expect(isPlatformPackage(n)).toBe(true);
    }
    expect(isPlatformPackage("symfony/php-ext")).toBe(false);
  });

  it("throws on malformed JSON", () => {
    expect(() => parseComposerProject("nope", "composer.json")).toThrow();
  });
});
