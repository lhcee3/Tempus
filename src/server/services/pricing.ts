import type { sql as SqlType } from "@/server/db";
import { RATE_USDC_PER_MIN } from "@/utils/constants";
import {
  getActiveWorkerCount,
  getAvgPickupSeconds,
} from "@/server/services/metrics";

type Sql = typeof SqlType;

const BASE_SURGE = 1;
const MAX_SURGE = 5;

/** Current market multiplier: queue depth + pickup latency + worker supply */
export async function getSurgeMultiplier(sql: Sql): Promise<number> {
  const depthRows = (await sql`
    SELECT COUNT(*)::int AS depth
    FROM tasks
    WHERE status = 'paid' AND is_gold = FALSE
  `) as { depth: number }[];

  const depth = depthRows[0]?.depth ?? 0;
  const avgPickup = await getAvgPickupSeconds(sql);
  const activeWorkers = await getActiveWorkerCount(sql);

  let multiplier = BASE_SURGE;

  if (depth >= 20) multiplier = Math.max(multiplier, MAX_SURGE);
  else if (depth >= 10) multiplier = Math.max(multiplier, 3);
  else if (depth >= 5) multiplier = Math.max(multiplier, 2);
  else if (depth >= 2) multiplier = Math.max(multiplier, 1.5);

  if (avgPickup !== null && avgPickup > 120) {
    multiplier = Math.min(MAX_SURGE, multiplier + 0.5);
  } else if (avgPickup !== null && avgPickup > 60) {
    multiplier = Math.min(MAX_SURGE, multiplier + 0.25);
  }

  if (depth > 0 && activeWorkers > 0 && depth / activeWorkers > 3) {
    multiplier = Math.min(MAX_SURGE, multiplier + 1);
  }

  return Math.round(multiplier * 100) / 100;
}

export async function getPriceQuote(sql: Sql) {
  const multiplier = await getSurgeMultiplier(sql);
  const effectiveRate =
    Math.round(RATE_USDC_PER_MIN * multiplier * 1_000_000) / 1_000_000;

  const depthRows = (await sql`
    SELECT COUNT(*)::int AS paid_queue_depth
    FROM tasks WHERE status = 'paid' AND is_gold = FALSE
  `) as { paid_queue_depth: number }[];

  const avgPickupSeconds = await getAvgPickupSeconds(sql);
  const activeWorkers = await getActiveWorkerCount(sql);

  return {
    baseRateUsdcPerMin: RATE_USDC_PER_MIN,
    surgeMultiplier: multiplier,
    effectiveRateUsdcPerMin: effectiveRate,
    paidQueueDepth: depthRows[0]?.paid_queue_depth ?? 0,
    avgPickupSeconds,
    activeWorkers,
    refundPolicy:
      "Full escrow refunded to payerAddress if no worker claims before expiresAt",
    minimumBillableSeconds: 15,
  };
}
