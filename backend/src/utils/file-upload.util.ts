import path from 'path';
import { randomUUID } from 'crypto';
import config from '../config/env';
import { AppError } from './AppError';

/**
 * Upload validation for agreement documents (PDF, JPEG, PNG).
 * Validates declared MIME type, extension, MIME/extension consistency, size and the actual
 * file signature ("magic bytes"), so a renamed executable cannot be uploaded as a PDF.
 */

type AllowedKind = 'pdf' | 'jpeg' | 'png';

const MIME_TO_KIND: Record<string, AllowedKind> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
};

const EXT_TO_KIND: Record<string, AllowedKind> = {
  '.pdf': 'pdf',
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.png': 'png',
};

const KIND_TO_CANONICAL: Record<AllowedKind, { mime: string; ext: string }> = {
  pdf: { mime: 'application/pdf', ext: '.pdf' },
  jpeg: { mime: 'image/jpeg', ext: '.jpg' },
  png: { mime: 'image/png', ext: '.png' },
};

export const ALLOWED_MIME_TYPES = Object.keys(MIME_TO_KIND);
export const ALLOWED_EXTENSIONS = Object.keys(EXT_TO_KIND);

const detectKind = (buffer: Buffer): AllowedKind | null => {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buffer.length >= 8 && png.every((b, i) => buffer[i] === b)) return 'png';
  return null;
};

/**
 * Sanitise a client-supplied filename for display/download purposes only.
 * The original name is never used to build a filesystem path.
 */
export const sanitizeFilename = (original: string): string => {
  const base = path.basename(original.replace(/\\/g, '/'));
  const UNSAFE = '"<>|:*?/\\';
  const cleaned = Array.from(base)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x20 || code === 0x7f || UNSAFE.includes(ch) ? '_' : ch;
    })
    .join('')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200);
  return cleaned || 'document';
};

export interface ValidatedUpload {
  buffer: Buffer;
  mimeType: string;
  extension: string;
  originalFilename: string;
  size: number;
}

/**
 * Validate an uploaded file and return its canonical metadata.
 */
export const validateUploadedFile = (file: Express.Multer.File | undefined): ValidatedUpload => {
  if (!file) {
    throw new AppError('Document file is required', 400, 'FILE_REQUIRED');
  }
  if (!file.buffer || !file.size || file.size === 0 || file.buffer.length === 0) {
    throw new AppError('Uploaded file is empty', 400, 'EMPTY_FILE');
  }
  if (file.size > config.upload.maxFileSize || file.buffer.length > config.upload.maxFileSize) {
    throw new AppError(
      `File size exceeds maximum allowed size of ${config.upload.maxFileSize / 1024 / 1024}MB`,
      413,
      'FILE_TOO_LARGE',
    );
  }

  const mimeKind = MIME_TO_KIND[file.mimetype];
  if (!mimeKind) {
    throw new AppError(
      'Invalid file type. Only PDF, JPEG, JPG and PNG files are allowed',
      400,
      'INVALID_FILE_TYPE',
    );
  }

  const originalFilename = sanitizeFilename(file.originalname);
  const extKind = EXT_TO_KIND[path.extname(originalFilename).toLowerCase()];
  if (!extKind) {
    throw new AppError(
      `Invalid file extension. Allowed extensions: ${ALLOWED_EXTENSIONS.join(', ')}`,
      400,
      'INVALID_FILE_EXTENSION',
    );
  }
  if (extKind !== mimeKind) {
    throw new AppError('File extension does not match file type', 400, 'FILE_TYPE_MISMATCH');
  }

  const contentKind = detectKind(file.buffer);
  if (contentKind && contentKind !== mimeKind) {
    // A genuine PDF/JPEG/PNG declared (and named) as a different allowed type
    throw new AppError(
      'File content does not match its declared type and extension',
      400,
      'FILE_TYPE_MISMATCH',
    );
  }
  if (contentKind !== mimeKind) {
    throw new AppError(
      'File content does not match its declared type',
      400,
      'INVALID_FILE_CONTENT',
    );
  }

  const canonical = KIND_TO_CANONICAL[contentKind];
  return {
    buffer: file.buffer,
    mimeType: canonical.mime,
    extension: canonical.ext,
    originalFilename,
    size: file.buffer.length,
  };
};

/** Generate a random, non-guessable storage key. */
export const generateStorageKey = (extension: string): string =>
  `${randomUUID()}${extension.toLowerCase()}`;

/** RFC 6266 / 5987 Content-Disposition value safe for any filename. */
export const contentDisposition = (filename: string, inline = false): string => {
  const safe = sanitizeFilename(filename);
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(safe);
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};
