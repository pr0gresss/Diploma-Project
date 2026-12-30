import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

function convertOffice(extension, input) {
  return new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/python3', ['/opt/preview.py', extension], {
      env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/tmp' },
      encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 24000,
    }, (error, pdf) => {
      if (error || pdf.subarray(0, 5).toString() !== '%PDF-') reject(new Error('Conversion failed'));
      else resolve(pdf);
    });
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

export function createTikaGateway({ token, convert = convertOffice, parserPort = 9998, maxBytes = 10 * 1024 * 1024, timeoutMs = 27000 }) {
  if (!token || !/^[A-Za-z0-9_-]{32,256}$/.test(token))
    throw new Error('TIKA_API_TOKEN must be 32-256 URL-safe characters');
  const expected = Buffer.from(`Bearer ${token}`);
  // A preview must never make the extraction worker fail its current job.
  const busy = new Set();
  return createServer(async (req, res) => {
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.writeHead(401).end(); req.resume(); return;
    }
    const preview = /^\/(docx?|pptx?)$/.exec(req.url);
    if (!preview && req.url !== '/tika') { res.writeHead(404).end(); req.resume(); return; }
    const method = preview ? 'POST' : 'PUT';
    if (req.method !== method) { res.writeHead(405, { Allow: method }).end(); req.resume(); return; }
    if (Number(req.headers['content-length']) > maxBytes) { res.writeHead(413).end(); req.resume(); return; }
    if (busy.has(method)) { res.writeHead(429, { 'Retry-After': '1' }).end(); req.resume(); return; }
    busy.add(method);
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
      if (preview) {
        const pdf = await convert(preview[1], Buffer.concat(chunks));
        res.writeHead(200, {
          'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Cache-Control': 'no-store',
        }).end(pdf);
        return;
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
    } finally { clearTimeout(timer); busy.delete(method); }
  });
}
