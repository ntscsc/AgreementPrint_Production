import { Request, Response, NextFunction } from 'express';
import { AnyZodObject, ZodError } from 'zod';
import { AppError } from '../utils/AppError';

const toValidationError = (error: ZodError): AppError => {
  const details = error.errors.map((err) => ({
    field: err.path.join('.'),
    message: err.message,
  }));
  const messages = details.map((d) => `${d.field}: ${d.message}`);
  return new AppError(
    `Validation failed: ${messages.join(', ')}`,
    400,
    'VALIDATION_ERROR',
    details
  );
};

/**
 * Validation middleware factory.
 * Validates request body, query and params against a Zod schema and replaces them with the
 * parsed (whitelisted / transformed) values so handlers never see unvalidated input.
 */
export const validate = (schema: AnyZodObject) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed: { body?: unknown; query?: unknown; params?: unknown } = await schema.parseAsync(
        {
          body: req.body,
          query: req.query,
          params: req.params,
        }
      );
      if (parsed.body !== undefined) {
        req.body = parsed.body;
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(toValidationError(error));
      } else {
        next(error);
      }
    }
  };
};
