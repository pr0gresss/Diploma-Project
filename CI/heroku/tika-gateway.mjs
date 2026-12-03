import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

export function createTikaGateway({ token, parserPort = 9998, maxBytes = 10 * 1024 * 1024, timeoutMs = 27000 }) {
  if (!token || !/^[A-Za-z0-9_-]{32,256}$/.test(token))
    throw new Error('TIKA_API_TOKEN must be 32-256 URL-safe characters');
  const expected = Buffer.from(`Bearer ${token}`);
  let busy = false;
  return createServer(async (req, res) => {
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.writeHead(401).end(); req.resume(); return;
    }
    if (req.url !== '/tika') { res.writeHead(404).end(); req.resume(); return; }
    if (req.method !== 'PUT') { res.writeHead(405, { Allow: 'PUT' }).end(); req.resume(); return; }
    if (Number(req.headers['content-length']) > maxBytes) { res.writeHead(413).end(); req.resume(); return; }
    if (busy) { res.writeHead(429, { 'Retry-After': '1' }).end(); req.resume(); return; }
    busy = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      if (!req.complete) { res.writeHead(408).end(); req.destroy(); }
    }, timeoutMs);
    res.on('close', () => controller.abort());
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) { res.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const response = await fetch(`http://127.0.0.1:${parserPort}/tika`, {
        method: 'PUT', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/octet-stream', Accept: 'text/plain' },
        body: Buffer.concat(chunks),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel(); res.writeHead(502).end(); return;
      }
      const output = [];
      let outputSize = 0;
      for await (const chunk of response.body) {
        outputSize += chunk.length;
        if (outputSize > 20 * 1024 * 1024) throw new Error('Extraction too large');
        output.push(chunk);
      }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end(Buffer.concat(output));
    } catch {
      if (!res.headersSent && !res.destroyed) res.writeHead(502).end();
    } finally { clearTimeout(timer); busy = false; }
  });
}
