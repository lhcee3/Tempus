import type { sql as SqlType } from "@/server/db";

type Sql = typeof SqlType;

export async function getIdempotentResponse<T>(
  sql: Sql,
  key: string,
): Promise<T | null> {
  const rows = (await sql`
    SELECT response FROM idempotency_keys
    WHERE key = ${key} AND expires_at > NOW()
  `) as { response: T }[];

  return rows[0]?.response ?? null;
}

export async function storeIdempotentResponse(
  sql: Sql,
  key: string,
  taskId: string,
  response: unknown,
) {
  await sql`
    INSERT INTO idempotency_keys (key, task_id, response)
    VALUES (${key}, ${taskId}, ${JSON.stringify(response)}::jsonb)
    ON CONFLICT (key) DO NOTHING
  `;
}
