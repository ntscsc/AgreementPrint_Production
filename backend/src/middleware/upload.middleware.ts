import multer from 'multer';
import config from '../config/env';
import { AppError } from '../utils/AppError';
import { ALLOWED_MIME_TYPES } from '../utils/file-upload.util';

/**
 * Multer configured with memory storage: files are validated (type, extension, magic bytes,
 * size) before anything is written to storage.
 */
export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          'Invalid file type. Only PDF, JPEG, JPG and PNG files are allowed',
          400,
          'INVALID_FILE_TYPE',
        ),
      );
    }
  },
  limits: {
    fileSize: config.upload.maxFileSize,
    files: 1,
    fields: 10,
    fieldSize: 10 * 1024,
  },
});

/** Single file upload in the "document" field */
export const uploadSingleDocument = upload.single('document');
