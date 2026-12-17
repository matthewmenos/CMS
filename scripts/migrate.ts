import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

async function main(): Promise<void> {
  const centralUrl = process.env.DATABASE_URL;
  if (!centralUrl) throw new Error("DATABASE_URL is required.");
  const central = new Pool({ connectionString: centralUrl, max: 1 });
  const client = await central.connect();
  try {
    await client.query("SET search_path TO public");
    const sql = await readFile(resolve("database.sql"), "utf8");
    await client.query(sql);
    console.log("Applied database.sql");
  } finally {
    client.release();
    await central.end();
  }
}

main().catch((cause: unknown) => {
  console.error("Database migration failed.", cause);
  process.exitCode = 1;
});
