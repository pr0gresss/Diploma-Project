import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { herokuSql, prepareMigrations } from './prepare-migrations.mjs';

test('preserves application SQL and isolates known Heroku role differences', async () => {
  const source = resolve(import.meta.dirname, '../../Backend/prisma/migrations');
  const destination = await mkdtemp(resolve(tmpdir(), 'heroku-migrations-'));
  try {
    const before = new Map();
    for (const entry of await readdir(source, { withFileTypes: true })) {
      if (entry.isDirectory()) before.set(entry.name, await readFile(resolve(source, entry.name, 'migration.sql'), 'utf8'));
    }
    await prepareMigrations(source, destination);
    const changed = [];
    for (const [name, sql] of before) {
      assert.equal(await readFile(resolve(source, name, 'migration.sql'), 'utf8'), sql);
      const result = await readFile(resolve(destination, name, 'migration.sql'), 'utf8');
      if (result !== sql.replace(/\r\n/g, '\n')) changed.push(name);
      assert.equal(herokuSql(name, sql.replace(/\r?\n/g, '\r\n')), result);
      assert.doesNotMatch(result.replace(/--[^\r\n]*/g, ''), /\b(app_read|app_write|admin)\b/i);
      if (name.endsWith('user_openai_settings')) {
        assert.match(result, /REVOKE ALL ON user_openai_settings FROM PUBLIC;/);
        assert.match(result, /CREATE TABLE user_openai_settings/);
      }
    }
    assert.deepEqual(changed.sort(), [
      '20261115120000_roles_and_privileges', '20261123120000_question_types_and_selections',
      '20261124100000_quiz_drafts', '20261203120000_user_openai_settings',
    ]);
    assert.throws(() => herokuSql('future_migration', 'GRANT SELECT ON secrets TO app_read;'), /Unrecognized/);
    assert.throws(() => herokuSql('20261115120000_roles_and_privileges', 'CREATE TABLE new_data(id int);'), /Role migration changed/);
  } finally { await rm(destination, { recursive: true, force: true }); }
});
