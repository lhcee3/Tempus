import { ALGORAND_ADDRESS_REGEX } from "@/utils/constants";
import { getPayerSpend } from "@/server/services/metrics";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ payerAddress: string }> },
) {
  const { payerAddress } = await params;

  if (!ALGORAND_ADDRESS_REGEX.test(payerAddress)) {
    return Response.json({ error: "Invalid payer address" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const days = Math.min(
    90,
    Math.max(1, Number.parseInt(searchParams.get("days") ?? "30", 10) || 30),
  );

  const { sql } = await import("@/server/db");
  const spend = await getPayerSpend(sql, payerAddress, days);

  return Response.json(spend);
}
