const templateStart = "-- TENANT_SCHEMA_TEMPLATE_START";
const templateEnd = "-- TENANT_SCHEMA_TEMPLATE_END";
const defaultTenantSchema = '"tenant_cop-agona-ahanta"';

export function tenantSchemaName(slug: string): string {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) throw new Error("Invalid church slug.");
  return `tenant_${slug}`;
}

export function tenantSchemaSql(databaseSql: string, slug: string): string {
  const schemaName = tenantSchemaName(slug);
  const start = databaseSql.indexOf(templateStart);
  const end = databaseSql.indexOf(templateEnd);
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("database.sql is missing a valid tenant schema template.");
  }
  const template = databaseSql.slice(start + templateStart.length, end);
  if (!template.includes(defaultTenantSchema)) {
    throw new Error("database.sql tenant template is missing its default schema identifier.");
  }
  return template.split(defaultTenantSchema).join(`"${schemaName}"`);
}
