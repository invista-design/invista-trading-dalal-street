import { body, handle } from "@/server/http";
import { previewTrade, submitTrade, SlipInput } from "@/server/trading";

export const dynamic = "force-dynamic";

export const POST = handle(["broker", "organiser"], async (actor, req) => {
  const b = await body<SlipInput & { preview?: boolean }>(req);
  const input: SlipInput = {
    buyerId: Number(b.buyerId),
    sellerId: Number(b.sellerId),
    assetId: Number(b.assetId),
    lots: String(b.lots ?? ""),
    price: String(b.price ?? ""),
    idempotencyKey: String(b.idempotencyKey ?? ""),
    confirmDuplicate: !!b.confirmDuplicate,
  };
  return b.preview ? previewTrade(actor!, input) : submitTrade(actor!, input);
});
