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

function splitStatements(sqlText) {
  const stmts = [];
  let current = "";
  let i = 0;
  const len = sqlText.length;

  while (i < len) {
    // Skip line comments (-- ...)
    if (sqlText[i] === "-" && i + 1 < len && sqlText[i + 1] === "-") {
      current += "--";
      i += 2;
      while (i < len && sqlText[i] !== "\n") {
        current += sqlText[i];
        i++;
      }
      continue;
    }

    // Skip block comments (/* ... */)
    if (sqlText[i] === "/" && i + 1 < len && sqlText[i + 1] === "*") {
      current += "/*";
      i += 2;
      while (i + 1 < len) {
        current += sqlText[i];
        if (sqlText[i] === "*" && sqlText[i + 1] === "/") {
          current += "/";
          i += 2;
          break;
        }
        i++;
      }
      continue;
    }

    // Skip single-quoted strings ('...')
    if (sqlText[i] === "'") {
      current += "'";
      i++;
      while (i < len) {
        if (sqlText[i] === "'") {
          if (i + 1 < len && sqlText[i + 1] === "'") {
            current += "''";
            i += 2;
            continue;
          }
          current += "'";
          i++;
          break;
        }
        current += sqlText[i];
        i++;
      }
      continue;
    }

    // Skip dollar-quoting ($$...$$)
    if (sqlText[i] === "$" && i + 1 < len && sqlText[i + 1] === "$") {
      current += "$$";
      i += 2;
      while (i + 1 < len) {
        current += sqlText[i];
        if (sqlText[i] === "$" && sqlText[i + 1] === "$") {
          current += "$";
          i += 2;
          break;
        }
        i++;
      }
      continue;
    }

    // Split on semicolons
    if (sqlText[i] === ";") {
      const trimmed = current.trim();
      if (trimmed) stmts.push(trimmed + ";");
      current = "";
      i++;
      continue;
    }

    current += sqlText[i];
    i++;
  }

  const trimmed = current.trim();
  if (trimmed) stmts.push(trimmed);

  return stmts;
}

for (const file of files) {
  const migration = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  console.log(`Applying ${file}…`);
  const stmts = splitStatements(migration);
  for (const stmt of stmts) {
    await sql.query(stmt);
  }
  console.log(`✓ ${file} (${stmts.length} statements)`);
}

console.log("Done.");
