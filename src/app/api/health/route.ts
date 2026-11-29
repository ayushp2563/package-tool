import { ok } from "@/lib/api";
import { getGithubToken } from "@/lib/github/parse-url";

// Reading the request keeps this handler dynamic: env is read per call, not at build time.
export async function GET(request: Request) {
  void request.headers;
  return ok({
    status: "ok",
    osvMode: process.env.PACKAGE_TOOL_OSV === "mock" ? "mock" : "live",
    githubTokenConfigured: Boolean(getGithubToken()),
  });
}
