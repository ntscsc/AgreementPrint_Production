import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError';
import { errorResponse } from '../utils/apiResponse';
import config from '../config/env';
import logger from '../utils/logger';
import { databasePublicError } from '../utils/database-error';

/**
 * Maximum unread request body (bytes) we are willing to drain before responding.
 * Larger bodies are not drained; the connection is closed instead.
 */
const MAX_DRAIN_BYTES = 12 * 1024 * 1024;

/**
 * When a request is rejected before its body was read (e.g. an upload rejected by
 * authentication), responding immediately makes the server close the socket while the
 * client is still sending the body, which surfaces on the client as ECONNRESET instead of
 * the actual 4xx response. Drain (discard) the remaining body first so the client always
 * receives the proper error response.
 */
const sendAfterDrain = (req: Request, res: Response, send: () => void): void => {
  const contentLength = parseInt(req.headers['content-length'] ?? '0', 10);
  const hasPendingBody =
    !req.complete && (contentLength > 0 || req.headers['transfer-encoding'] !== undefined);

  if (!hasPendingBody || req.readableEnded) {
    send();
    return;
  }

  if (contentLength > MAX_DRAIN_BYTES) {
    res.setHeader('Connection', 'close');
    send();
    return;
  }

  let sent = false;
  const finish = (): void => {
    if (sent) return;
    sent = true;
    send();
  };
  req.once('end', finish);
  req.once('error', finish);
  req.once('close', finish);
  req.resume();
};

const mapKnownError = (
  err: unknown,
): { message: string; code: string; status: number; details?: unknown } | null => {
  const databaseError = databasePublicError(err);
  if (databaseError) return databaseError;
  if (err instanceof ZodError) {
    return {
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      status: 400,
      details: err.issues.map((e) => ({ field: e.path.join('.'), message: e.message })),
    };
  }

  if (err instanceof AppError) {
    return { message: err.message, code: err.code, status: err.statusCode, details: err.details };
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return {
        message: `File size exceeds maximum allowed size of ${config.upload.maxFileSize / 1024 / 1024}MB`,
        code: 'FILE_TOO_LARGE',
        status: 413,
      };
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return {
        message: 'Unexpected file field. Upload a single file in the "document" field',
        code: 'INVALID_UPLOAD_FIELD',
        status: 400,
      };
    }
    return { message: 'Invalid file upload', code: 'INVALID_UPLOAD', status: 400 };
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    return { message: 'Invalid JSON format', code: 'INVALID_JSON', status: 400 };
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.too.large'
  ) {
    return { message: 'Request body too large', code: 'PAYLOAD_TOO_LARGE', status: 413 };
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return { message: 'Resource already exists', code: 'CONFLICT', status: 409 };
    }
    if (err.code === 'P2025') {
      return { message: 'Resource not found', code: 'NOT_FOUND', status: 404 };
    }
    if (err.code === 'P2003') {
      return {
        message: 'Operation violates a data relationship constraint',
        code: 'CONSTRAINT_VIOLATION',
        status: 409,
      };
    }
  }

  if (err instanceof Error && err.message === 'Not allowed by CORS') {
    return { message: 'Origin not allowed', code: 'CORS_NOT_ALLOWED', status: 403 };
  }

  return null;
};

/**
 * Global error handling middleware
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  const known = mapKnownError(err);

  if (known) {
    if (known.status >= 500) {
      logger.error(`AppError: ${known.message}`, { code: known.code, path: req.path });
    }
    sendAfterDrain(req, res, () => {
      errorResponse(res, known.message, known.code, known.status, known.details);
    });
    return;
  }

  logger.error('Unexpected request error', {
    name: err.name,
    method: req.method,
    path: req.path,
  });

  sendAfterDrain(req, res, () => {
    errorResponse(res, 'Internal server error', 'INTERNAL_ERROR', 500);
  });
};

/**
 * Handle 404 - Route not found
 */
export const notFoundHandler = (req: Request, res: Response): void => {
  sendAfterDrain(req, res, () => {
    errorResponse(res, `Route not found: ${req.method} ${req.path}`, 'NOT_FOUND', 404);
  });
};
