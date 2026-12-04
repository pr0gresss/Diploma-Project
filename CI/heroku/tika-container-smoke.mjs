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
  for (let attempt = 0; attempt < 50; attempt++) {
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
  console.log('Tika container startup, extraction and authorization passed.');
} catch (error) {
  if (started) console.error(docker(['logs', name]));
  throw error;
} finally { if (started) docker(['stop', name]); }
