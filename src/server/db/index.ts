import { neon } from "@neondatabase/serverless";
import { env } from "@/server/env";

/**
 * Neon serverless SQL client.
 * Use tagged template literals for parameterized queries:
 *   await sql`SELECT * FROM tasks WHERE id = ${taskId}`
 */
export const sql = neon(env.DATABASE_URL);
