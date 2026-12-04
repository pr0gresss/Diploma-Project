import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { createTikaGateway } from './tika-gateway.mjs';

test('only authorized PUT /tika reaches the private parser', async () => {
  let calls = 0;
  const parser = createServer(async (req, res) => {
    calls++;
    assert.equal(req.url, '/tika');
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['x-tika-config'], undefined);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), 'document');
    res.setHeader('content-type', 'text/plain');
    res.end('extracted text');
  });
  parser.listen(0, '127.0.0.1');
  await once(parser, 'listening');
  const gateway = createTikaGateway({ token: 'a'.repeat(32), parserPort: parser.address().port });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const origin = `http://127.0.0.1:${gateway.address().port}`;
  try {
    assert.equal((await fetch(`${origin}/tika`, { method: 'PUT', body: 'document' })).status, 401);
    const headers = { authorization: `Bearer ${'a'.repeat(32)}`, 'x-tika-config': 'untrusted' };
    assert.equal((await fetch(`${origin}/config`, { headers })).status, 404);
    assert.equal((await fetch(`${origin}/tika`, { headers })).status, 405);
    assert.equal((await fetch(`${origin}/tika?url=evil`, { method: 'PUT', headers })).status, 404);
    const response = await fetch(`${origin}/tika`, { method: 'PUT', headers, body: 'document' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'extracted text');
    assert.equal(calls, 1);
  } finally {
    gateway.closeAllConnections(); parser.closeAllConnections();
    await Promise.all([new Promise(r => gateway.close(r)), new Promise(r => parser.close(r))]);
  }
});

test('requires a strong token and rejects oversized uploads', async () => {
  assert.throws(() => createTikaGateway({ token: '' }), /TIKA_API_TOKEN/);
  const gateway = createTikaGateway({ token: 'a'.repeat(32), maxBytes: 3 });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${gateway.address().port}/tika`, {
      method: 'PUT', headers: { authorization: `Bearer ${'a'.repeat(32)}` }, body: 'large',
    });
    assert.equal(response.status, 413);
  } finally { gateway.closeAllConnections(); await new Promise(r => gateway.close(r)); }
});
