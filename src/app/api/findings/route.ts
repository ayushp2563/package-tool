import { fail, ok } from "@/lib/api";
import { getRegistry } from "@/lib/registry";
import { flattenFindings, summarize } from "@/lib/summary";


export async function GET() {
  try {
    const projects = await getRegistry().list();
    return ok({ summary: summarize(projects), findings: flattenFindings(projects) });
  } catch (err) {
    return fail(err);
  }
}
