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

test('only authenticated Office requests reach conversion and extraction stays independent', async () => {
  const token = 'a'.repeat(32);
  const headers = { authorization: 'Bearer ' + token };
  const started = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const parser = createServer((req, res) => res.end('parsed'));
  parser.listen(0, '127.0.0.1');
  await once(parser, 'listening');
  const gateway = createTikaGateway({
    token, parserPort: parser.address().port,
    convert: async (ext, bytes) => {
      started.resolve([ext, bytes.toString()]);
      return finished.promise;
    },
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const base = 'http://127.0.0.1:' + gateway.address().port;
  const post = { method: 'POST', headers, body: 'slides' };
  try {
    assert.equal((await fetch(base + '/pptx', {method:'POST'})).status, 401);
    assert.equal((await fetch(base + '/pptm', post)).status, 404);
    assert.equal((await fetch(base + '/pptx', {headers})).status, 405);
    const preview = fetch(base + '/pptx', post);
    assert.deepEqual(await started.promise, ['pptx', 'slides']);
    assert.equal((await fetch(base + '/docx', post)).status, 429);
    assert.equal(await (await fetch(base + '/tika', {...post, method:'PUT'})).text(), 'parsed');
    finished.resolve(Buffer.from('%PDF-1.7'));
    const response = await preview;
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('content-length'), '8');
    assert.equal(await response.text(), '%PDF-1.7');
  } finally {
    finished.resolve(Buffer.alloc(0));
    gateway.closeAllConnections(); parser.closeAllConnections();
    gateway.close(); parser.close();
  }
});
