import { buildWorkbook } from "@/server/export";
import { currentActor, fail } from "@/server/http";
import { UserError } from "@/server/market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await currentActor();
    if (actor?.kind !== "organiser") throw new UserError("Organiser login needed", "FORBIDDEN", 403);
    const buf = await buildWorkbook();
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Market_Mayhem_Results_${stamp}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
