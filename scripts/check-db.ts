import { Pool } from "pg";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await pool.query("SET search_path TO public");
    const churches = await pool.query("SELECT slug, name, is_active FROM public.churches ORDER BY slug");
    const schemas = await pool.query("SELECT schema_name FROM information_schema.schemata WHERE schema_name LIKE 'tenant_%' ORDER BY schema_name");
    const tenantSchemas = [];
    for (const church of churches.rows) {
      const schemaName = `tenant_${church.slug}`;
      const tables = await pool.query(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = $1
            AND table_name IN ('members','announcements','sermons','bible_bookmarks','bible_notes','bible_reading_plans','reminder_preferences')
          ORDER BY table_name`,
        [schemaName],
      );
      tenantSchemas.push({
        church: church.slug,
        schema: schemaName,
        featureTables: tables.rows.map((row) => row.table_name),
      });
    }
    console.log(JSON.stringify({
      churches: churches.rows,
      schemas: schemas.rows.map((row) => row.schema_name),
      tenantSchemas,
      sessionConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
    }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exitCode = 1;
});
