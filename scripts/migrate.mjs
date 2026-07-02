#!/usr/bin/env node
/**
 * Apply SQL migrations in src/server/db/migrations/ to Neon.
 * Usage: node scripts/migrate.mjs [003]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, "..", "src/server/db/migrations");

function loadDatabaseUrl() {
  const envPath = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(envPath)) {
    console.error("Missing .env.local with DATABASE_URL");
    process.exit(1);
  }
  const match = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL=(.+)$/m);
  if (!match) {
    console.error("DATABASE_URL not set in .env.local");
    process.exit(1);
  }
  return match[1].trim().replace(/^"|"$/g, "");
}

const filter = process.argv[2];
const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .filter((f) => !filter || f.startsWith(filter));

if (files.length === 0) {
  console.error("No migration files matched");
  process.exit(1);
}

const sql = neon(loadDatabaseUrl());

for (const file of files) {
  const migration = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  console.log(`Applying ${file}…`);
  // Run the entire migration as a single query (files use IF NOT EXISTS and are idempotent)
  // Using split(";") would break DO $$ blocks that contain semicolons.
  await sql.query(migration);
  console.log(`✓ ${file}`);
}

console.log("Done.");
