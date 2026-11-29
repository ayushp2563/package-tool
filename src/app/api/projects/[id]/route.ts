import { fail, ok } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { getRegistry } from "@/lib/registry";


export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!(await getRegistry().remove(id))) throw new AppError("NOT_FOUND", "Project not found", 404);
    return ok({ removed: id });
  } catch (err) {
    return fail(err);
  }
}
