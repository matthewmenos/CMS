import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { tenantSchemaName, tenantSchemaSql } from "../src/server/tenant-schema";

const databaseSql = await readFile(new URL("../database.sql", import.meta.url), "utf8");

test("tenant template generates an isolated schema for each valid church slug", () => {
  const firstChurch = tenantSchemaSql(databaseSql, "cop-agona-ahanta");
  const secondChurch = tenantSchemaSql(databaseSql, "new-church");

  assert.match(firstChurch, /CREATE SCHEMA IF NOT EXISTS "tenant_cop-agona-ahanta"/);
  assert.match(secondChurch, /CREATE SCHEMA IF NOT EXISTS "tenant_new-church"/);
  assert.match(secondChurch, /SET search_path TO "tenant_new-church", public/);
  assert.doesNotMatch(secondChurch, /tenant_cop-agona-ahanta/);
  assert.doesNotMatch(secondChurch, /CREATE TABLE IF NOT EXISTS churches/);
});

test("tenant schema names reject invalid slugs before SQL interpolation", () => {
  assert.equal(tenantSchemaName("new-church"), "tenant_new-church");
  assert.throws(() => tenantSchemaSql(databaseSql, 'new"; DROP SCHEMA public;--'), /Invalid church slug/);
});

test("account uniqueness is scoped to a church", () => {
  assert.match(databaseSql, /CREATE UNIQUE INDEX IF NOT EXISTS idx_global_users_church_username_lower ON global_users\(church_id, LOWER\(username\)\)/);
  assert.match(databaseSql, /CREATE UNIQUE INDEX IF NOT EXISTS idx_global_users_church_email_lower ON global_users\(church_id, LOWER\(email\)\)/);
  assert.doesNotMatch(databaseSql, /username VARCHAR\(80\) NOT NULL UNIQUE/);
  assert.doesNotMatch(databaseSql, /email VARCHAR\(254\) NOT NULL UNIQUE/);
});
