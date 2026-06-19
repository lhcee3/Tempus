import { NextResponse } from "next/server";
import { sql } from "@/server/db";
import { env } from "@/server/env";
import { sendOrEnqueue, processOutbox } from "@/server/services/payoutOutbox";

/**
 * Vercel Cron (every minute):
 * 1. Release stale claims
 * 2. Expire old tasks + refund unclaimed paid tasks
 * 3. Retry failed payouts/refunds in outbox
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const released = (await sql`
    UPDATE tasks
    SET status = 'paid', claimed_at = NULL, started_at = NULL, worker_address = NULL
    WHERE status = 'claimed'
      AND claimed_at < NOW() - INTERVAL '2 minutes'
    RETURNING id
  `) as { id: string }[];

  const expired = (await sql`
    UPDATE tasks
    SET status = 'expired'
    WHERE status IN ('pending_payment', 'paid')
      AND expires_at < NOW()
    RETURNING id, escrow_amount, payer_address
  `) as { id: string; escrow_amount: number; payer_address: string | null }[];

  let refundsQueued = 0;
  for (const task of expired) {
    if (task.payer_address && task.escrow_amount > 0) {
      await sendOrEnqueue(sql, {
        taskId: task.id,
        toAddress: task.payer_address,
        amount: task.escrow_amount,
        kind: "refund",
      });
      refundsQueued++;
    }
  }

  const outbox = await processOutbox(sql);

  return NextResponse.json({
    releasedClaims: released.length,
    expiredTasks: expired.length,
    refundsQueued,
    outbox,
  });
}
