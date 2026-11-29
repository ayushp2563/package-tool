import { describe, expect, it } from "vitest";
import { parseNpmProject } from "./npm";

const pkg = JSON.stringify({
  dependencies: { lodash: "^4.17.15", exact: "1.0.0", absent: "^2.0.0" },
  devDependencies: { jest: "^29.0.0" },
});

describe("parseNpmProject", () => {
  it("prefers lockfile v3 versions and flags direct/dev", () => {
    const lock = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "": {},
        "node_modules/lodash": { version: "4.17.15" },
        "node_modules/jest": { version: "29.7.0", dev: true },
        "node_modules/jest/node_modules/@scope/inner": { version: "2.0.0", dev: true },
        "node_modules/workspace-link": { link: true },
      },
    });
    const refs = parseNpmProject(pkg, "package.json", { kind: "package-lock.json", text: lock });
    const byName = Object.fromEntries(refs.map((r) => [r.name, r]));
    expect(byName.lodash).toMatchObject({ version: "4.17.15", resolution: "lockfile", direct: true, dev: false });
    expect(byName.jest).toMatchObject({ version: "29.7.0", dev: true, direct: true });
    expect(byName["@scope/inner"]).toMatchObject({ version: "2.0.0", direct: false });
    expect(byName["workspace-link"]).toBeUndefined();
    // direct deps the lockfile does not mention stay visible
    expect(byName.absent).toMatchObject({ version: null, resolution: "unresolved" });
    expect(byName.exact).toMatchObject({ version: "1.0.0", resolution: "declared-exact" });
  });

  it("reads lockfile v1 nested dependencies", () => {
    const lock = JSON.stringify({
      lockfileVersion: 1,
      dependencies: {
        lodash: { version: "4.17.15", dependencies: { nested: { version: "0.0.1" } } },
      },
    });
    const refs = parseNpmProject(pkg, "package.json", { kind: "package-lock.json", text: lock });
    expect(refs.map((r) => `${r.name}@${r.version}`)).toEqual(
      expect.arrayContaining(["lodash@4.17.15", "nested@0.0.1"]),
    );
  });

  it("falls back to declared versions without a lockfile", () => {
    const refs = parseNpmProject(pkg, "package.json");
    const byName = Object.fromEntries(refs.map((r) => [r.name, r]));
    expect(byName.lodash).toMatchObject({ version: null, range: "^4.17.15", resolution: "unresolved" });
    expect(byName.exact).toMatchObject({ version: "1.0.0", resolution: "declared-exact" });
    expect(byName.jest.dev).toBe(true);
  });

  it("parses yarn.lock (classic and berry)", () => {
    const classic = `# yarn lockfile v1\n\nlodash@^4.17.15:\n  version "4.17.15"\n  resolved "https://x"\n\n"@scope/a@^1.0.0", "@scope/a@^1.1.0":\n  version "1.1.2"\n`;
    const refs = parseNpmProject(pkg, "package.json", { kind: "yarn.lock", text: classic });
    expect(refs.map((r) => `${r.name}@${r.version}`)).toEqual(
      expect.arrayContaining(["lodash@4.17.15", "@scope/a@1.1.2"]),
    );
    const berry = `__metadata:\n  version: 6\n\n"lodash@npm:^4.17.15":\n  version: 4.17.15\n  resolution: "lodash@npm:4.17.15"\n`;
    const refs2 = parseNpmProject(pkg, "package.json", { kind: "yarn.lock", text: berry });
    expect(refs2.find((r) => r.name === "lodash")?.version).toBe("4.17.15");
  });

  it("parses pnpm-lock.yaml (v6 and v9 key styles)", () => {
    const pnpm = `lockfileVersion: '6.0'\n\nimporters:\n  .:\n    dependencies:\n      lodash:\n        version: 4.17.15\n\npackages:\n\n  /lodash@4.17.15:\n    resolution: {integrity: x}\n\n  /@scope/pkg@2.3.4(peer@1.0.0):\n    resolution: {integrity: y}\n\n  minimist@1.2.0:\n    resolution: {integrity: z}\n`;
    const refs = parseNpmProject(pkg, "package.json", { kind: "pnpm-lock.yaml", text: pnpm });
    expect(refs.map((r) => `${r.name}@${r.version}`)).toEqual(
      expect.arrayContaining(["lodash@4.17.15", "@scope/pkg@2.3.4", "minimist@1.2.0"]),
    );
  });

  it("rejects non-object package.json", () => {
    expect(() => parseNpmProject("[]", "package.json")).toThrow(/JSON object/);
    expect(() => parseNpmProject("{oops", "package.json")).toThrow();
  });
});
