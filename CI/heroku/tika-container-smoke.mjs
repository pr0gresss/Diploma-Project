import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';

const image = process.argv[2];
assert.ok(image, 'Pass the built Tika image tag');
const name = `tika-smoke-${process.pid}`;
const token = 'ci-only-tika-token-with-no-production-value';
function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || 'Docker command failed');
  return result.stdout.trim();
}
let started = false;
try {
  docker(['run', '--detach', '--rm', '--name', name, '-p', '127.0.0.1:18080:8080', '-e', `TIKA_API_TOKEN=${token}`, image]);
  started = true;
  let ready = false;
  // Cold JVM and OCR startup can take over a minute on shared CI runners.
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch('http://127.0.0.1:18080/tika', {
        method: 'PUT', headers: { Authorization: `Bearer ${token}` },
        body: 'Heroku Tika extraction smoke test.', signal: AbortSignal.timeout(5000),
      });
      const text = await response.text();
      if (response.ok && text.includes('Heroku Tika extraction smoke test.')) { ready = true; break; }
    } catch { /* JVM may still be starting. */ }
    await setTimeout(1000);
  }
  assert.ok(ready, 'Tika must start and extract text through the authenticated gateway');
  assert.equal((await fetch('http://127.0.0.1:18080/tika', { method: 'PUT', body: 'unauthorized' })).status, 401);
  for (const ext of ['doc', 'docx', 'ppt', 'pptx']) {
    const body = await readFile(new URL('../../Backend/test/fixtures/office.' + ext, import.meta.url));
    const url = 'http://127.0.0.1:18080/' + ext;
    assert.equal((await fetch(url, { method: 'POST', body })).status, 401);
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body, signal: AbortSignal.timeout(25000),
    });
    assert.equal(response.status, 200, ext + ' conversion failed');
    const pdf = Buffer.from(await response.arrayBuffer());
    assert.equal(pdf.length, Number(response.headers.get('content-length')));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  }
  console.log('Tika extraction, four Office conversions and authorization passed.');
} catch (error) {
  if (started) console.error(docker(['logs', name]));
  throw error;
} finally { if (started) docker(['stop', name]); }
