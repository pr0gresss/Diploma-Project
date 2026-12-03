import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const grantFiles = new Set([
  '20261123120000_question_types_and_selections',
  '20261124100000_quiz_drafts',
  '20261203120000_user_openai_settings',
]);

export function herokuSql(name, sql) {
  // A Windows build and a Linux CI build must produce the same history checksums.
  sql = sql.replace(/\r\n/g, '\n');
  if (name === '20261115120000_roles_and_privileges') {
    if (createHash('sha256').update(sql).digest('hex') !== '9c9e3b0088e5aa99211f6ebf263069b6853c2ae513393e7060b25ee970f14611')
      throw new Error('Role migration changed; review the Heroku profile before replacing it');
    return '-- Heroku uses its managed owner credential, not local NOLOGIN groups.\n'
      + 'CREATE EXTENSION IF NOT EXISTS pgcrypto;\n'
      + 'REVOKE ALL ON SCHEMA public FROM PUBLIC;\n';
  }
  let output = sql;
  if (grantFiles.has(name)) {
    output = output.replace(/^GRANT [^\r\n;]+ TO (?:app_read|app_write|admin);\r?\n/gm, '')
      .replace('REVOKE ALL ON user_openai_settings FROM PUBLIC, app_read;',
        'REVOKE ALL ON user_openai_settings FROM PUBLIC;');
  }
  if (/\b(?:app_read|app_write|admin)\b/i.test(output.replace(/--[^\r\n]*/g, '')))
    throw new Error(`Unrecognized role SQL in ${name}; review the Heroku profile`);
  return output;
}

export async function prepareMigrations(source, destination) {
  if (resolve(source) === resolve(destination)) throw new Error('Migration paths must differ');
  await mkdir(destination, { recursive: true });
  await cp(resolve(source, 'migration_lock.toml'), resolve(destination, 'migration_lock.toml'));
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sql = await readFile(resolve(source, entry.name, 'migration.sql'), 'utf8');
    await mkdir(resolve(destination, entry.name), { recursive: true });
    await writeFile(resolve(destination, entry.name, 'migration.sql'), herokuSql(entry.name, sql));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 4) throw new Error('Usage: prepare-migrations.mjs SOURCE DESTINATION');
  await prepareMigrations(resolve(process.argv[2]), resolve(process.argv[3]));
}
