import { Pool } from "pg";
import { createPasswordHash } from "../src/server/password";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tenantSchemaSql } from "../src/server/tenant-schema";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

async function main(): Promise<void> {
  const connectionString = required("DATABASE_URL");
  const churchName = required("CHURCH_NAME");
  const churchSlug = required("CHURCH_SLUG");
  const username = required("ADMIN_USERNAME");
  const email = required("ADMIN_EMAIL").toLowerCase();
  const password = required("ADMIN_PASSWORD");
  if (!/^[a-z0-9-]{1,80}$/.test(churchSlug)) throw new Error("CHURCH_SLUG must contain lowercase letters, digits, or hyphens.");
  if (!/^[a-zA-Z0-9._]{3,30}$/.test(username)) throw new Error("ADMIN_USERNAME is invalid.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("ADMIN_EMAIL is invalid.");
  if (password.length < 8 || password.startsWith("replace-")) {
    throw new Error("ADMIN_PASSWORD must be a unique password with at least 8 characters.");
  }
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("SET search_path TO public");
    await client.query("BEGIN");
    const existingChurch = await client.query(
      "SELECT id FROM public.churches WHERE slug = $1",
      [churchSlug],
    );
    if (existingChurch.rowCount) throw new Error(`Church "${churchSlug}" is already registered; choose a new CHURCH_SLUG.`);
    const existing = await client.query(
      `SELECT u.id FROM public.global_users u
         JOIN public.churches c ON c.id = u.church_id
        WHERE c.slug = $3 AND (LOWER(u.username) = LOWER($1) OR LOWER(u.email) = $2)`,
      [username, email, churchSlug],
    );
    if (existing.rowCount) throw new Error("An account with the bootstrap username or email already exists.");
    const church = await client.query<{ id: string }>(
      `INSERT INTO public.churches (name, slug)
       VALUES ($1, $2) RETURNING id`,
      [churchName, churchSlug],
    );
    const databaseSql = await readFile(resolve("database.sql"), "utf8");
    await client.query(tenantSchemaSql(databaseSql, churchSlug));
    await client.query(
      `INSERT INTO public.global_users (church_id, username, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'admin')`,
      [church.rows[0].id, username, email, createPasswordHash(password)],
    );
    await client.query("COMMIT");
    console.log(`Created church "${churchSlug}" and its initial administrator.`);
  } catch (cause) {
    await client.query("ROLLBACK");
    throw cause;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((cause: unknown) => {
  console.error("Initial administrator setup failed.", cause);
  process.exitCode = 1;
});
