import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function verifyHistory(client, migrations) {
  const { rows } = await client.query("SELECT to_regclass('public._prisma_migrations') AS history");
  if (!rows[0].history) return;
  const applied = await client.query('SELECT migration_name, checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
  for (const row of applied.rows) {
    if (!/^\d{14}_[a-z0-9_]+$/.test(row.migration_name)) throw new Error('Unexpected migration name');
    const sql = await readFile(resolve(migrations, row.migration_name, 'migration.sql'));
    if (createHash('sha256').update(sql).digest('hex') !== row.checksum)
      throw new Error('Database migration profile differs; use a fresh Heroku database or an explicit reviewed migration');
  }
}
