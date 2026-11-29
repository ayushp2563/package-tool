import { connection } from "next/server";
import { ok } from "@/lib/api";
import { getGithubToken } from "@/lib/github/parse-url";


export async function GET() {
  await connection();
  return ok({
    status: "ok",
    osvMode: process.env.PACKAGE_TOOL_OSV === "mock" ? "mock" : "live",
    githubTokenConfigured: Boolean(getGithubToken()),
  });
}
