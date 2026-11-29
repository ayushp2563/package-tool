import { describe, expect, it } from "vitest";
import { getGithubToken, parseRepoUrl } from "./parse-url";

describe("parseRepoUrl", () => {
  it.each([
    ["https://github.com/ayushp2563/package-tool", "github.com", "ayushp2563", "package-tool"],
    ["https://github.com/ayushp2563/package-tool.git", "github.com", "ayushp2563", "package-tool"],
    ["https://github.com/a/b/", "github.com", "a", "b"],
    ["https://github.com/a/b/tree/main/src", "github.com", "a", "b"],
    ["git@github.com:owner/repo.git", "github.com", "owner", "repo"],
    ["ssh://git@github.com/owner/repo.git", "github.com", "owner", "repo"],
    ["owner/repo", "github.com", "owner", "repo"],
    ["https://GitHub.com/Owner/Repo", "github.com", "Owner", "Repo"],
  ])("parses %s", (input, host, owner, repo) => {
    const r = parseRepoUrl(input);
    expect(r).toMatchObject({ host, owner, repo, url: `https://${host}/${owner}/${repo}` });
  });

  it.each(["", "   ", "not a url", "ftp://github.com/a/b", "https://github.com/onlyowner", "https://github.com/a/-rm"])(
    "rejects %j",
    (input) => {
      expect(() => parseRepoUrl(input)).toThrowError(expect.objectContaining({ code: "INVALID_URL" }));
    },
  );

  it("rejects credentials embedded in the URL", () => {
    expect(() => parseRepoUrl("https://user:secret@github.com/a/b")).toThrow(/credentials/);
    expect(() => parseRepoUrl("https://ghp_abc@github.com/a/b")).toThrow(/credentials/);
  });

  it("rejects option-injection style names", () => {
    expect(() => parseRepoUrl("https://github.com/--upload-pack=x/repo")).toThrow();
  });
});

describe("getGithubToken", () => {
  it("prefers PACKAGE_TOOL_GITHUB_TOKEN over GITHUB_TOKEN", () => {
    expect(getGithubToken({ PACKAGE_TOOL_GITHUB_TOKEN: "a", GITHUB_TOKEN: "b" })).toBe("a");
    expect(getGithubToken({ GITHUB_TOKEN: "b" })).toBe("b");
    expect(getGithubToken({})).toBeUndefined();
    expect(getGithubToken({ GITHUB_TOKEN: "" })).toBeUndefined();
  });
});
