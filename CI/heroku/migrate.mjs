import { Client } from 'pg';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { verifyHistory } from './verify-history.mjs';

// Refuse a local/Compose history rather than silently mixing migration profiles.
const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  await verifyHistory(client, resolve(import.meta.dirname, '../../prisma/heroku-migrations'));
} catch {
  console.error('Heroku migration preflight failed. Check database connectivity and use the Heroku migration profile consistently.');
  process.exitCode = 1;
} finally { await client.end(); }
if (!process.exitCode) {
  const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', 'CI/heroku/prisma.config.ts'], { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
}
