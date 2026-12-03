// Isolated PostgreSQL + HTTP test. Never sends requests to OpenAI.
import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Client } from 'pg';
import { Test } from '@nestjs/testing';

const database = `ai_settings_test_${randomBytes(8).toString('hex')}`;
const originalUrl = process.env.DATABASE_URL;
assert.ok(originalUrl, 'DATABASE_URL is required for a disposable database test');
const admin = new Client({ connectionString: originalUrl });
let created = false;
let app;
let connection;
try {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${database}"`);
  created = true;
  const url = new URL(originalUrl);
  url.pathname = `/${database}`;
  Object.assign(process.env, {
    DATABASE_URL: url.toString(), NODE_ENV: 'test', STORAGE_DRIVER: 'local',
    JWT_SECRET: 'isolated-ai-settings-test-only-secret-value',
    STORAGE_ROOT: `.storage/${database}`, PROCESSING_WORKER_ENABLED: 'false',
    AI_KEYRING: JSON.stringify({ test: Buffer.alloc(32, 9).toString('base64') }), AI_ACTIVE_KEY_ID: 'test',
  });
  const migration = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', 'prisma7.config.ts'], { env: process.env, encoding: 'utf8' });
  assert.equal(migration.status, 0, 'Disposable database migrations must succeed');
  const { AppModule } = await import('../dist/app.module.js');
  const { OPENAI_CLIENT_FACTORY } = await import('../dist/infrastructure/ai/completions.service.js');
  const { OBJECT_STORAGE } = await import('../dist/infrastructure/storage/object-storage.interface.js');
  const objects = new Map();
  const noteOutput = { displayName: 'Transactions', content: '# Transactions\n\nTransactions are atomic.' };
  let noteMode = 'ok', noteStarted, finishNote;
  const storage = {
    put: async (key, value) => { objects.set(key, String(value)); },
    getText: async key => objects.get(key), get: async key => Buffer.from(objects.get(key) ?? ''),
    exists: async key => objects.has(key), delete: async key => { objects.delete(key); },
  };
  let providerFailure = false;
  let lastModelKey;
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(OBJECT_STORAGE).useValue(storage)
    .overrideProvider(OPENAI_CLIENT_FACTORY).useValue((options) => ({
      chat: { completions: { create: async (input) => {
        if (input.messages.some(message => message.content.includes('Create clear, structured study notes'))) {
          assert.equal(options.apiKey, 'synthetic-alice-secret-1234');
          assert.ok(input.messages[1].content.includes('Transactions are atomic.'));
          if (noteMode === 'fail') throw new Error('sensitive-note-provider-data');
          if (noteMode === 'pending') { noteStarted(); await new Promise(resolve => { finishNote = resolve; }); }
          return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(noteMode === 'blank' ? { ...noteOutput, content: ' ' } : noteOutput) } }] };
        }
        if (providerFailure) throw Object.assign(new Error('synthetic-provider-secret'), { status: 401 });
        return { choices: [{ message: { content: 'OK' } }] };
      } } },
      models: { list: async () => {
        lastModelKey = options.apiKey;
        return { data: [
          { id: 'dall-e-3', created: 6 },
          { id: 'gpt-6.2-astra', created: 9 },
          { id: 'text-embedding-3-small', created: 7 },
          { id: 'gpt-4.1-mini', created: 5 },
          { id: 'whisper-1', created: 8 },
          { id: 'gpt-4o-2024-08-06', created: 4 },
        ] };
      } },
    })).compile();
  app = module.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  const origin = await app.getUrl();
  async function request(path, method = 'GET', token, body) {
    const response = await fetch(origin + path, { method, headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, text: await response.text() };
  }
  async function register(name) {
    const r = await request('/auth/register', 'POST', undefined, { email: `${name}@example.test`, password: 'TestPassword!2026' });
    assert.equal(r.status, 201);
    return JSON.parse(r.text);
  }
  const a = await register('alice');
  const b = await register('bob');
  assert.equal((await request('/me/ai-settings')).status, 401);
  assert.equal((await request('/me/ai-settings/models', 'GET', b.accessToken)).status, 503);
  const transient = await request('/me/ai-settings/models', 'POST', b.accessToken, { apiKey: 'synthetic-bob-transient' });
  assert.equal(transient.status, 200);
  assert.deepEqual(JSON.parse(transient.text).models, ['gpt-6.2-astra', 'gpt-4.1-mini']);
  assert.equal(lastModelKey, 'synthetic-bob-transient');
  assert.equal(JSON.parse((await request('/me/ai-settings', 'GET', b.accessToken)).text).configured, false);
  assert.equal((await request('/me/ai-settings/models', 'POST', b.accessToken, { apiKey: ' ', model: 'ignored' })).status, 400);
  const key = 'synthetic-alice-secret-1234';
  const save = await request('/me/ai-settings', 'PUT', a.accessToken, { apiKey: key, model: 'gpt-4.1-mini' });
  assert.equal(save.status, 200);
  assert.equal(JSON.parse(save.text).keyLast4, '1234');
  assert.ok(!save.text.includes(key));
  assert.deepEqual(JSON.parse((await request('/me/ai-settings/models', 'GET', a.accessToken)).text).models, ['gpt-6.2-astra', 'gpt-4.1-mini']);
  assert.equal(lastModelKey, key);
  assert.equal(JSON.parse((await request('/me/ai-settings', 'GET', b.accessToken)).text).configured, false);
  assert.equal((await request('/me/ai-settings', 'PUT', b.accessToken, { model: 'gpt-4o' })).status, 400);
  const invalid = await request('/me/ai-settings', 'PUT', b.accessToken, { apiKey: key, model: 'gpt-4o', userId: a.user.id });
  assert.equal(invalid.status, 400);
  assert.ok(!invalid.text.includes(key));
  connection = new Client({ connectionString: url.toString() });
  await connection.connect();
  const row = (await connection.query('SELECT * FROM user_openai_settings')).rows[0];
  assert.ok(!JSON.stringify(row).includes(key));
  assert.equal((await connection.query("SELECT has_table_privilege('app_read', 'user_openai_settings', 'SELECT') AS permitted")).rows[0].permitted, false);
  assert.equal((await request('/me/ai-settings', 'PUT', a.accessToken, { model: 'gpt-4o' })).status, 200);
  // Study-note generation: real migrations/auth/metadata/jobs, mocked provider/storage.
  const workspace = (await connection.query('INSERT INTO workspaces(owner_user_id,name) VALUES($1,$2) RETURNING id',[a.user.id,'AI notes test'])).rows[0];
  const material = (await connection.query('INSERT INTO materials(workspace_id,original_filename,display_name,mime_type,size_bytes,storage_key) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [workspace.id,'source.pdf','Transactions','application/pdf',16,'test/source.pdf'])).rows[0];
  const generatePath = '/materials/' + material.id + '/study-guides/generate';
  assert.equal((await request(generatePath,'POST',undefined,{})).status,401);
  assert.equal((await request(generatePath,'POST',b.accessToken,{})).status,404);
  assert.equal((await request(generatePath,'POST',a.accessToken,{})).status,409);
  objects.set('test/extracted.txt','Transactions are atomic.');
  await connection.query("UPDATE materials SET processing_status='READY',extracted_text_key=$1 WHERE id=$2",['test/extracted.txt',material.id]);
  assert.equal((await request(generatePath,'POST',a.accessToken,{content:'client-source-override'})).status,400);
  const generated = await request(generatePath,'POST',a.accessToken,{displayName:'My revision notes'});
  assert.equal(generated.status,201);
  const note = JSON.parse(generated.text);
  assert.equal(note.displayName,'My revision notes');
  const readNote = await request('/study-guides/'+note.id,'GET',a.accessToken);
  assert.equal(readNote.status,200);assert.equal(JSON.parse(readNote.text).content,noteOutput.content);
  assert.equal((await request('/study-guides/'+note.id,'GET',b.accessToken)).status,404);
  assert.equal((await connection.query("SELECT status FROM processing_jobs WHERE material_id=$1 AND job_type='GENERATE_GUIDE'",[material.id])).rows[0].status,'SUCCEEDED');
  assert.equal((await connection.query('SELECT processing_status FROM materials WHERE id=$1',[material.id])).rows[0].processing_status,'READY');
  for(const mode of ['fail','blank']) {
    noteMode=mode;
    const failed=await request(generatePath,'POST',a.accessToken,{});
    assert.equal(failed.status,503);assert.ok(!failed.text.includes('sensitive-note-provider-data'));
  }
  assert.equal((await connection.query('SELECT count(*)::int AS n FROM study_guides WHERE material_id=$1',[material.id])).rows[0].n,1);
  assert.equal((await connection.query("SELECT count(*)::int AS n FROM processing_jobs WHERE material_id=$1 AND job_type='GENERATE_GUIDE' AND status='FAILED'",[material.id])).rows[0].n,2);
  // Two simultaneous requests cannot both reserve an active generation job.
  noteMode='pending';
  let started = new Promise(resolve => { noteStarted=resolve; });
  const first=request(generatePath,'POST',a.accessToken,{});
  await started;
  assert.equal((await request(generatePath,'POST',a.accessToken,{})).status,409);
  noteMode='ok';finishNote();assert.equal((await first).status,201);
  // An expired job cannot publish content when the provider eventually returns.
  noteMode='pending';started=new Promise(resolve=>{noteStarted=resolve;});
  const expired=request(generatePath,'POST',a.accessToken,{});await started;
  await connection.query("UPDATE processing_jobs SET status='FAILED',finished_at=now(),error_message='expired by test' WHERE material_id=$1 AND job_type='GENERATE_GUIDE' AND status='RUNNING'",[material.id]);
  noteMode='ok';finishNote();assert.equal((await expired).status,409);
  assert.equal((await connection.query('SELECT count(*)::int AS n FROM study_guides WHERE material_id=$1',[material.id])).rows[0].n,2);
  assert.equal([...objects.keys()].filter(key=>key.startsWith('study-guides/')).length,2);
  // Publication recovery must wait for an in-flight commit before cleanup.
  const { StudyGuidesRepository } = await import('../dist/modules/study-guides/study-guides.repository.js');
  const publicationJob = (await connection.query("INSERT INTO processing_jobs(material_id,job_type,status,started_at) VALUES($1,'GENERATE_GUIDE','RUNNING',now()) RETURNING id",[material.id])).rows[0];
  const publishing = new Client({connectionString:url.toString()});await publishing.connect();
  let committed=false;
  try {
    await publishing.query('BEGIN');
    await publishing.query("UPDATE processing_jobs SET status='SUCCEEDED',finished_at=now() WHERE id=$1",[publicationJob.id]);
    const pendingId=randomUUID(), pendingKey='study-guides/'+pendingId+'/content.md';
    objects.set(pendingKey,noteOutput.content);
    await publishing.query('INSERT INTO study_guides(id,material_id,display_name,storage_key) VALUES($1,$2,$3,$4)',[pendingId,material.id,'Pending commit notes',pendingKey]);
    const recovery=app.get(StudyGuidesRepository).recoverGeneratedPublication(publicationJob.id,pendingId,pendingKey);
    let waiting=false;
    for(let i=0;i<50&&!waiting;i++) {
      waiting=(await connection.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=$1 AND wait_event_type='Lock'",[database])).rows[0].n>0;
      if(!waiting)await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.ok(waiting,'Recovery must wait for the pending publisher job-row lock');
    await publishing.query('COMMIT');committed=true;
    assert.equal((await recovery).id,pendingId);
    assert.equal((await connection.query('SELECT status FROM processing_jobs WHERE id=$1',[publicationJob.id])).rows[0].status,'SUCCEEDED');
    assert.ok(objects.has(pendingKey));
  } finally { if(!committed)await publishing.query('ROLLBACK');await publishing.end(); }
  objects.set('test/extracted.txt',' ');
  assert.equal((await request(generatePath,'POST',a.accessToken,{})).status,400);
  objects.delete('test/extracted.txt');
  assert.equal((await request(generatePath,'POST',a.accessToken,{})).status,404);
  console.log('PASS: backend-only study-note generation, owned extracted content, private Markdown, duplicate/expired jobs and safe failures');
  assert.equal((await request('/me/ai-settings/test', 'POST', a.accessToken)).status, 200);
  providerFailure = true;
  const failure = await request('/me/ai-settings/test', 'POST', a.accessToken);
  assert.equal(failure.status, 503);
  assert.equal(JSON.parse(failure.text).details.reason, 'key_invalid');
  assert.ok(!failure.text.includes('synthetic-provider-secret'));
  assert.equal((await request('/me/ai-settings/test', 'POST', a.accessToken)).status, 503);
  assert.equal((await request('/me/ai-settings/test', 'POST', a.accessToken)).status, 429);
  // Both users have the same source IP, but must have independent limits.
  assert.equal((await request('/me/ai-settings/test', 'POST', b.accessToken)).status, 503);
  assert.equal((await request('/me/ai-settings', 'GET', a.accessToken)).status, 200);
  assert.equal((await request('/me/ai-settings', 'DELETE', a.accessToken)).status, 204);
  assert.equal(JSON.parse((await request('/me/ai-settings', 'GET', a.accessToken)).text).configured, false);
  await request('/me/ai-settings', 'PUT', b.accessToken, { apiKey: 'synthetic-bob', model: 'gpt-4o' });
  await connection.query('DELETE FROM users WHERE id=$1', [b.user.id]);
  assert.equal((await connection.query('SELECT count(*)::int AS n FROM user_openai_settings')).rows[0].n, 0);
  console.log('PASS: isolated migrations, authenticated HTTP, per-user encryption/isolation, safe errors, reporting grants and cascade deletion');
} catch (error) {
  console.error(`AI settings integration failed (${error.name}): ${error instanceof assert.AssertionError ? error.message : 'check local database access and build output'}`);
  process.exitCode = 1;
} finally {
  await app?.close();
  await connection?.end();
  if (created && /^ai_settings_test_[a-f0-9]{16}$/.test(database)) {
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  }
  await admin.end();
}
