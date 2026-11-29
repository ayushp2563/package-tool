import { fail, ok } from "@/lib/api";
import { getRegistry } from "@/lib/registry";


export async function POST(request: Request) {
  try {
    const payload = (await request.json().catch(() => ({}))) as { projectId?: unknown };
    const projectId = typeof payload.projectId === "string" ? payload.projectId : undefined;
    const registry = getRegistry();
    await registry.scan(projectId);
    return ok({ projects: await registry.list() });
  } catch (err) {
    return fail(err);
  }
}
