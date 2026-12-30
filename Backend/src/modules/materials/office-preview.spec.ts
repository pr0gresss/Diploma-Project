import { convertOffice } from './office-preview.js';

describe('Office preview routing', () => {
  const sample = Buffer.from('%PDF-1.7');
  const original = Buffer.from('Office input');
  const key = 'materials/id/original.pptx';
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function setup() {
    vi.stubEnv('PREVIEW_URL', '');
    vi.stubEnv('PREVIEW_VIA_TIKA', 'true');
    vi.stubEnv('TIKA_URL', 'https://parser.example.org');
    vi.stubEnv('TIKA_API_TOKEN', 'parser-token');
    const request = vi.fn().mockResolvedValue(
      new Response(sample, {
        headers: { 'content-length': String(sample.length) },
      }),
    );
    vi.stubGlobal('fetch', request);
    return request;
  }
  it('uses the authenticated parser on Heroku', async () => {
    const request = setup();
    expect(await convertOffice(key, original)).toEqual(sample);
    const [url, options] = request.mock.calls[0];
    expect(url.href).toBe('https://parser.example.org/pptx');
    expect(options.headers.Authorization).toBe('Bearer parser-token');
    expect(options.redirect).toBe('error');
  });
  it('never sends the parser token to a standalone converter', async () => {
    const request = setup();
    vi.stubEnv('PREVIEW_URL', 'http://preview:8080');
    vi.stubEnv('PREVIEW_API_TOKEN', '');
    await convertOffice(key, original);
    const [url, options] = request.mock.calls[0];
    expect(url.href).toBe('http://preview:8080/pptx');
    expect(options.headers.Authorization).toBeUndefined();
  });
  it('fails closed without parser credentials', async () => {
    const request = setup();
    vi.stubEnv('TIKA_API_TOKEN', '');
    await expect(convertOffice(key, original)).rejects.toThrow(
      'Office preview unavailable',
    );
    expect(request).not.toHaveBeenCalled();
  });
});
