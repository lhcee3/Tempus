import type { sql as SqlType } from "@/server/db";

type Sql = typeof SqlType;

const WINDOW_MS = 60_000;
const LIMITS = {
  "task:create:ip": 30,
  "task:claim:wallet": 60,
  "task:submit:wallet": 60,
} as const;

type LimitKey = keyof typeof LIMITS;

export async function checkRateLimit(
  sql: Sql,
  bucket: LimitKey,
  id: string,
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const key = `${bucket}:${id}`;
  const limit = LIMITS[bucket];

  const rows = (await sql`
    SELECT count, window_start FROM rate_limit_buckets WHERE bucket_key = ${key}
  `) as { count: number; window_start: string }[];

  const now = Date.now();
  const existing = rows[0];

  if (!existing) {
    await sql`
      INSERT INTO rate_limit_buckets (bucket_key, count, window_start)
      VALUES (${key}, 1, NOW())
      ON CONFLICT (bucket_key) DO UPDATE
      SET count = 1, window_start = NOW()
    `;
    return { allowed: true };
  }

  const windowStart = new Date(existing.window_start).getTime();
  if (now - windowStart > WINDOW_MS) {
    await sql`
      UPDATE rate_limit_buckets
      SET count = 1, window_start = NOW()
      WHERE bucket_key = ${key}
    `;
    return { allowed: true };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.ceil(
      (WINDOW_MS - (now - windowStart)) / 1000,
    );
    return { allowed: false, retryAfterSeconds };
  }

  await sql`
    UPDATE rate_limit_buckets
    SET count = count + 1
    WHERE bucket_key = ${key}
  `;

  return { allowed: true };
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown"
  );
}
