import { StorageError } from '../../common/errors/index.js';

export function previewKey(storageKey: string) {
  return storageKey.slice(0, storageKey.lastIndexOf('/') + 1) + 'preview.pdf';
}

export function isOffice(key: string) {
  return /\.(docx?|pptx?)$/i.test(key);
}

const limit = 20 * 1024 * 1024;
export async function convertOffice(
  key: string,
  data: Buffer,
): Promise<Buffer> {
  const gateway =
    !process.env.PREVIEW_URL && process.env.PREVIEW_VIA_TIKA === 'true';
  const url = gateway ? process.env.TIKA_URL : process.env.PREVIEW_URL;
  const token = gateway
    ? process.env.TIKA_API_TOKEN
    : process.env.PREVIEW_API_TOKEN;
  const unavailable = new StorageError('Office preview unavailable');
  if (!url || (gateway && (!token || !url.startsWith('https://'))))
    throw unavailable;
  try {
    const response = await fetch(new URL('/' + key.split('.').pop(), url), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      body: new Uint8Array(data),
    });
    const length = Number(response.headers.get('content-length'));
    if (!response.ok || !response.body || !(length > 0 && length <= limit)) {
      await response.body?.cancel();
      throw unavailable;
    }
    const pdf = Buffer.from(await response.arrayBuffer());
    if (pdf.length !== length || pdf.subarray(0, 5).toString() !== '%PDF-')
      throw unavailable;
    return pdf;
  } catch {
    throw unavailable;
  }
}
