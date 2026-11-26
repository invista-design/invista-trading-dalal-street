import { sql } from "@/server/db";
import { currentActor, fail } from "@/server/http";
import { UserError } from "@/server/market";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await currentActor();
    if (!actor) throw new UserError("Please sign in", "UNAUTHORISED", 401);
    const { id } = await ctx.params;
    const [d] = await sql`select filename, mime, data, published from news_documents where id = ${Number(id)}`;
    if (!d || (!d.published && actor.kind !== "organiser")) throw new UserError("File not found", "NOT_FOUND", 404);
    return new Response(new Uint8Array(d.data), {
      headers: {
        "Content-Type": d.mime,
        "Content-Disposition": `inline; filename="${String(d.filename).replace(/[^\w. -]/g, "_")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
