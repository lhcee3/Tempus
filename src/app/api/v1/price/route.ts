import { sql } from "@/server/db";
import { getPriceQuote } from "@/server/services/pricing";

export async function GET() {
  const quote = await getPriceQuote(sql);
  return Response.json(quote);
}
