import { z } from "zod";

/**
 * All environment variables are validated once at startup.
 * Copy `.env.example` to `.env.local` and fill in real values before running.
 */
const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .url()
    .startsWith("postgresql://", { message: "DATABASE_URL must be a Postgres connection string" }),

  PLATFORM_MNEMONIC: z
    .string()
    .min(1, "PLATFORM_MNEMONIC is required (25-word Algorand mnemonic)"),

  PLATFORM_ADDRESS: z
    .string()
    .regex(/^[A-Z2-7]{58}$/, "PLATFORM_ADDRESS must be a valid 58-character Algorand address"),

  ALGORAND_NETWORK: z.enum(["MAINNET", "TESTNET"]).default("TESTNET"),

  ALGONODE_BASE_URL_TESTNET: z.string().url().optional(),
  ALGONODE_BASE_URL_MAINNET: z.string().url().optional(),

  CRON_SECRET: z.string().min(8, "CRON_SECRET must be at least 8 characters"),

  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
});

function parseEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid environment variables:\n${formatted}\n\nSee .env.example for required values.`,
    );
  }

  return result.data;
}

/** Validated, typed environment variables. Throws on first access if misconfigured. */
export const env = parseEnv();
