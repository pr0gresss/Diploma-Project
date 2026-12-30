import * as CFB from 'cfb';
import { fromBuffer } from 'yauzl';
import { basename, extname } from 'node:path';
import {
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../common/errors/index.js';

export const MAX_MATERIAL_SIZE_BYTES = 10 * 1024 * 1024;

export const PDF_MIME_TYPE = 'application/pdf';
export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const materialTypes = {
  pdf: PDF_MIME_TYPE,
  docx: DOCX_MIME_TYPE,
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  ppt: 'application/vnd.ms-powerpoint',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
} as const;
export type MaterialExtension = keyof typeof materialTypes;
export const ALLOWED_MATERIAL_MIME_TYPES = Object.values(materialTypes);
export type AllowedMaterialMimeType = (typeof materialTypes)[MaterialExtension];

export interface UploadedMaterialFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface ValidatedMaterialFile {
  mimeType: AllowedMaterialMimeType;
  extension: MaterialExtension;
  originalFilename: string;
  displayName: string;
  sizeBytes: number;
  buffer: Buffer;
}

/**
 * Validates the actual bytes, not only the browser-supplied MIME type, so a
 * renamed executable cannot enter the document pipeline.
 */
export async function validateMaterialFile(
  file: UploadedMaterialFile,
): Promise<ValidatedMaterialFile> {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new ValidationError('A file is required');
  }
  if (file.size < 1 || file.buffer.length < 1) {
    throw new ValidationError('The file is empty');
  }
  if (
    file.size > MAX_MATERIAL_SIZE_BYTES ||
    file.buffer.length > MAX_MATERIAL_SIZE_BYTES
  ) {
    throw new PayloadTooLargeError('The file exceeds the 10 MiB limit', {
      maxBytes: MAX_MATERIAL_SIZE_BYTES,
    });
  }

  const originalFilename = sanitizeOriginalFilename(file.originalname);

  const extension = extname(originalFilename)
    .slice(1)
    .toLowerCase() as MaterialExtension;
  if (!Object.hasOwn(materialTypes, extension)) throw unsupported();
  const mimeType = materialTypes[extension];
  const supplied = (file.mimetype ?? '').split(';')[0].trim().toLowerCase();
  const aliases: Partial<Record<MaterialExtension, string[]>> = {
    md: ['text/plain', 'text/x-markdown'],
    csv: ['text/plain', 'application/vnd.ms-excel', 'application/csv'],
    ppt: ['application/mspowerpoint', 'application/x-mspowerpoint'],
  };
  const generic = !supplied || supplied === 'application/octet-stream';
  if (
    supplied !== mimeType &&
    !aliases[extension]?.includes(supplied) &&
    !(generic && extension !== 'pdf' && extension !== 'docx')
  )
    throw unsupported();
  if (!(await validContent(extension, file.buffer)))
    throw new UnsupportedMediaTypeError(
      'Invalid ' + extension.toUpperCase() + ' file content',
    );
  return {
    mimeType,
    extension,
    originalFilename,
    displayName: defaultDisplayName(originalFilename),
    sizeBytes: file.buffer.length,
    buffer: file.buffer,
  };
}
function unsupported() {
  return new UnsupportedMediaTypeError(
    'Supported files are PDF, DOCX, DOC, PPTX, PPT, TXT, MD and CSV',
    { allowedMimeTypes: ALLOWED_MATERIAL_MIME_TYPES },
  );
}

export function sanitizeOriginalFilename(filename: string): string {
  const safe = basename(filename ?? '').trim();

  if (!safe) {
    throw new ValidationError('The file name is required');
  }
  if (safe.length > 255) {
    throw new ValidationError('The file name must not exceed 255 characters');
  }

  return safe;
}

export function defaultDisplayName(filename: string): string {
  const name = filename
    .slice(0, filename.length - extname(filename).length)
    .trim();
  return (name || filename).slice(0, 255);
}

export function validateDisplayName(
  value: string,
  field = 'displayName',
): string {
  const normalized = value?.trim();

  if (!normalized) {
    throw new ValidationError(`${field} must not be blank`);
  }
  if (normalized.length > 255) {
    throw new ValidationError(`${field} must not exceed 255 characters`);
  }

  return normalized;
}

function isPdf(buffer: Buffer): boolean {
  return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
}

function validContent(
  ext: MaterialExtension,
  buffer: Buffer,
): boolean | Promise<boolean> {
  if (ext === 'pdf') return isPdf(buffer);
  if (ext === 'docx' || ext === 'pptx') return validOfficeZip(buffer, ext);
  if (ext === 'doc' || ext === 'ppt') {
    if (
      buffer.length < 512 ||
      buffer.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1'
    )
      return false;
    try {
      const archive = CFB.read(buffer, { type: 'buffer' });
      const stream = CFB.find(
        archive,
        ext === 'doc' ? '/WordDocument' : '/PowerPoint Document',
      );
      return stream?.type === 2 && stream.size > 0;
    } catch {
      return false;
    }
  }
  if (isPdf(buffer) || buffer.includes(0)) return false;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return (
      !!text.trim() &&
      !buffer.some((b) => b < 9 || b === 11 || (b > 13 && b < 32))
    );
  } catch {
    return false;
  }
}

// Inspect central directory entries without inflating the contents.
function validOfficeZip(
  buffer: Buffer,
  ext: 'pptx' | 'docx',
): Promise<boolean> {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50)
    return Promise.resolve(false);
  const main = ext === 'pptx' ? 'ppt/presentation.xml' : 'word/document.xml';
  return new Promise((resolve) =>
    fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return resolve(false);
      let total = 0;
      const names = new Set<string>();
      const finish = (ok: boolean) => {
        zip.close();
        resolve(ok);
      };
      zip.on('error', () => finish(false));
      zip.on('end', () =>
        finish(names.has('[Content_Types].xml') && names.has(main)),
      );
      zip.on('entry', (entry) => {
        total += entry.uncompressedSize;
        if (
          total > 256 * 1024 * 1024 ||
          entry.isEncrypted() ||
          /vbaProject\.bin$/i.test(entry.fileName)
        )
          return finish(false);
        if (entry.uncompressedSize > 0) names.add(entry.fileName);
        zip.readEntry();
      });
      if (zip.entryCount > 10000) return finish(false);
      zip.readEntry();
    }),
  );
}
