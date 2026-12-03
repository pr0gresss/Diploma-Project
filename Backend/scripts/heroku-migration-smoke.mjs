// Applies the Heroku profile to a disposable database owned by a non-CREATEROLE user.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Client } from 'pg';
import { prepareMigrations } from '../../CI/heroku/prepare-migrations.mjs';
import { verifyHistory } from '../../CI/heroku/verify-history.mjs';

const suffix = randomBytes(8).toString('hex');
const database = `heroku_test_${suffix}`, role = `heroku_owner_${suffix}`;
const password = randomBytes(24).toString('hex');
assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is required');
const admin = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
let roleCreated = false, dbCreated = false, temporary, connection;
try {
  await admin.connect();
  await admin.query(`CREATE ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${password}'`);
  roleCreated = true;
  await admin.query(`CREATE DATABASE "${database}" OWNER "${role}"`);
  dbCreated = true;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${database}`; url.username = role; url.password = password;
  temporary = await mkdtemp(resolve('prisma/.heroku-test-'));
  await prepareMigrations(resolve('prisma/migrations'), resolve(temporary, 'migrations'));
  const config = resolve(temporary, 'config.ts');
  await writeFile(config, `import { defineConfig } from 'prisma/config';\nexport default defineConfig({schema: ${JSON.stringify(resolve('prisma/schema.prisma'))}, migrations: {path: ${JSON.stringify(resolve(temporary, 'migrations'))}}, datasource: {url: process.env.DATABASE_URL}});\n`);
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', config], {
      env: { ...process.env, DATABASE_URL: url.toString() }, encoding: 'utf8', timeout: 60000,
    });
    assert.equal(result.status, 0, `Heroku migration pass ${i + 1} failed: ${result.stdout}\n${result.stderr}`);
  }
  connection = new Client({ connectionString: url.toString() });
  await connection.connect();
  await verifyHistory(connection, resolve(temporary, 'migrations'));
  await assert.rejects(verifyHistory(connection, resolve('prisma/migrations')), /profile differs/);
  const { rows } = await connection.query('SELECT rolcreaterole, rolsuper FROM pg_roles WHERE rolname = current_user');
  assert.equal(rows[0].rolcreaterole, false); assert.equal(rows[0].rolsuper, false);
  const tables = await connection.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  assert.ok(tables.rows.some(row => row.tablename === 'user_openai_settings'));
  const grants = await connection.query("SELECT has_table_privilege('public', 'user_openai_settings', 'SELECT') AS readable");
  assert.equal(grants.rows[0].readable, false);
  const indexes = await connection.query("SELECT indexdef FROM pg_indexes WHERE tablename = 'processing_jobs'");
  assert.ok(indexes.rows.some(row => row.indexdef.includes('GENERATE_GUIDE')));
  console.log('Heroku migrations passed twice with a restricted database owner; API keys remain private.');
} finally {
  await connection?.end();
  if (dbCreated) await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  if (roleCreated) await admin.query(`DROP ROLE "${role}"`);
  await admin.end();
  if (temporary) await rm(temporary, { recursive: true, force: true });
}
