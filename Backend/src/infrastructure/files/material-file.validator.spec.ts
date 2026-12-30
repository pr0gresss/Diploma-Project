import { readFileSync } from 'node:fs';
import {
  validateMaterialFile,
  validateDisplayName,
  sanitizeOriginalFilename,
  defaultDisplayName,
  PDF_MIME_TYPE,
  DOCX_MIME_TYPE,
  MAX_MATERIAL_SIZE_BYTES,
} from './material-file.validator.js';

describe('material file validation', () => {
  const file = (
    buffer: Buffer,
    originalname = 'notes.pdf',
    mimetype = PDF_MIME_TYPE,
  ) => ({
    buffer,
    originalname,
    mimetype,
    size: buffer.length,
  });
  it('accepts PDF signatures and normalizes display names', async () => {
    expect(
      await validateMaterialFile(file(Buffer.from('%PDF-1.7'))),
    ).toMatchObject({
      extension: 'pdf',
      displayName: 'notes',
      sizeBytes: 8,
    });
    expect(defaultDisplayName('.pdf')).toBe('.pdf');
    expect(validateDisplayName(' Notes ')).toBe('Notes');
    expect(sanitizeOriginalFilename('notes.pdf')).toBe('notes.pdf');
  });

  const fixture = (ext: string) =>
    readFileSync(
      new URL('../../../test/fixtures/office.' + ext, import.meta.url),
    );
  it.each(['docx', 'pptx', 'doc', 'ppt'])(
    'validates %s structure',
    async (ext) => {
      const data = fixture(ext);
      await expect(
        validateMaterialFile(
          file(
            data,
            'office.' + ext.toUpperCase(),
            ext === 'docx' ? DOCX_MIME_TYPE : 'application/octet-stream',
          ),
        ),
      ).resolves.toMatchObject({ extension: ext });
      const other = ext.startsWith('doc')
        ? 'ppt' + ext.slice(3)
        : 'doc' + ext.slice(3);
      await expect(
        validateMaterialFile(
          file(
            data,
            'office.' + other,
            other === 'docx' ? DOCX_MIME_TYPE : 'application/octet-stream',
          ),
        ),
      ).rejects.toThrow();
    },
  );
  it.each([
    ['md', 'text/plain', 'text/markdown'],
    ['txt', 'text/plain', 'text/plain'],
    ['csv', 'application/vnd.ms-excel', 'text/csv'],
  ])('normalizes %s', async (ext, mime, canonical) => {
    await expect(
      validateMaterialFile(
        file(Buffer.from('Žąsis,東京'), 'notes.' + ext, mime),
      ),
    ).resolves.toMatchObject({ mimeType: canonical });
    await expect(
      validateMaterialFile(file(Buffer.from([0, 255]), 'notes.' + ext, mime)),
    ).rejects.toThrow();
  });
  it.each([
    Buffer.alloc(0),
    Buffer.from('invalid'),
    Buffer.from('PK'),
    Buffer.from([0x50, 0x4b, 3, 4]),
    Buffer.from('not zip [Content_Types].xml word/'),
  ])('rejects malformed DOCX bytes %#', async (buffer) => {
    await expect(
      validateMaterialFile(file(buffer, 'notes.docx', DOCX_MIME_TYPE)),
    ).rejects.toThrow();
  });
  it('rejects missing files, oversized content and mismatched types', async () => {
    for (const input of [
      undefined as never,
      file(Buffer.alloc(MAX_MATERIAL_SIZE_BYTES + 1)),
      file(Buffer.from('not PDF')),
      file(Buffer.from('%PDF-1.7'), 'notes.exe'),
      file(Buffer.from('%PDF-1.7'), 'notes.pdf', 'text/plain'),
    ]) {
      await expect(validateMaterialFile(input)).rejects.toThrow();
    }
  });
  it.each(['', ' ', 'a'.repeat(256)])(
    'rejects blank and oversized names',
    (name) => {
      expect(() => validateDisplayName(name)).toThrow();
      expect(() => sanitizeOriginalFilename(name)).toThrow();
    },
  );
});
