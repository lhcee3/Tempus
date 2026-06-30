import type { sql as SqlType } from "@/server/db";

type Sql = typeof SqlType;

export async function flagPayerIsWorker(
  sql: Sql,
  taskId: string,
  payerAddress: string,
  workerAddress: string,
) {
  if (payerAddress !== workerAddress) return;

  await sql`
    INSERT INTO abuse_flags (kind, task_id, payer_address, worker_address, details)
    VALUES (
      'payer_is_worker',
      ${taskId},
      ${payerAddress},
      ${workerAddress},
      ${JSON.stringify({ message: "Payer address matches worker address" })}::jsonb
    )
  `;
}

export async function flagWalletCluster(
  sql: Sql,
  payerAddress: string,
  workerAddress: string,
) {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n
    FROM tasks
    WHERE payer_address = ${payerAddress}
      AND worker_address = ${workerAddress}
      AND created_at > NOW() - INTERVAL '1 hour'
  `) as { n: number }[];

  if ((rows[0]?.n ?? 0) < 5) return;

  await sql`
    INSERT INTO abuse_flags (kind, payer_address, worker_address, details)
    VALUES (
      'wallet_cluster',
      ${payerAddress},
      ${workerAddress},
      ${JSON.stringify({ message: "Repeated payer/worker pairing in 1 hour" })}::jsonb
    )
  `;
}

export async function getOpenFlagCount(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n FROM abuse_flags WHERE status = 'open'
  `) as { n: number }[];
  return rows[0]?.n ?? 0;
}
