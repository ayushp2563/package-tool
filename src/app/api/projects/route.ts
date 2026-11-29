import { z } from "zod";
import { fail, ok } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { getRegistry } from "@/lib/registry";


const body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("local"), path: z.string().min(1), bulk: z.boolean().optional() }),
  z.object({ kind: z.literal("github"), url: z.string().min(1) }),
]);

export async function GET() {
  try {
    return ok({ projects: await getRegistry().list() });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new AppError("INVALID_REQUEST", 'Send {"kind":"local","path":"..."} or {"kind":"github","url":"..."}');
    }
    const registry = getRegistry();
    const input = parsed.data;
    if (input.kind === "github") {
      const res = await registry.addGithub(input.url);
      return ok({ projects: [res.project], created: res.created ? 1 : 0 }, res.created ? 201 : 200);
    }
    if (input.bulk) {
      const res = await registry.addLocalBulk(input.path);
      return ok(
        { projects: [...res.added, ...res.existing], created: res.added.length, skipped: res.skipped },
        res.added.length ? 201 : 200,
      );
    }
    const res = await registry.addLocal(input.path);
    return ok({ projects: [res.project], created: res.created ? 1 : 0 }, res.created ? 201 : 200);
  } catch (err) {
    return fail(err);
  }
}
