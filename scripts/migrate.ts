import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { PoolClient } from "pg";

async function applyMigration(pool: Pool | PoolClient, file: string): Promise<void> {
  const sql = await readFile(resolve("migrations", file), "utf8");
  await pool.query("BEGIN");
  try {
    await pool.query(sql);
    await pool.query("COMMIT");
    console.log(`Applied ${file}`);
  } catch (cause) {
    await pool.query("ROLLBACK");
    throw cause;
  }
}

async function main(): Promise<void> {
  const centralUrl = process.env.DATABASE_URL;
  if (!centralUrl) throw new Error("DATABASE_URL is required.");
  const central = new Pool({ connectionString: centralUrl, max: 1 });
  const client = await central.connect();
  try {
    await client.query("SET search_path TO public");
    await applyMigration(client, "001-central.sql");
    const churches = await client.query<{ slug: string }>("SELECT slug FROM churches WHERE is_active = TRUE");
    for (const church of churches.rows) {
      if (!/^[a-z0-9-]{1,80}$/.test(church.slug)) throw new Error(`Invalid church slug: ${church.slug}`);
      const tenantSchema = `tenant_${church.slug}`;
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${tenantSchema}"`);
      await client.query(`SET search_path TO "${tenantSchema}", public`);
      await applyMigration(client, "002-tenant.sql");
      await applyMigration(client, "003-features.sql");
    }
  } finally {
    client.release();
    await central.end();
  }
}

main().catch((cause: unknown) => {
  console.error("Database migration failed.", cause);
  process.exitCode = 1;
});
