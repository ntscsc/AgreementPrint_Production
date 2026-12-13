/**
 * Application Error Utility
 * Wrapper for consistent error handling
 */

import { AppError as BaseAppError } from './AppError';

/**
 * Custom application error with code, message, and status
 */
export class AppError extends BaseAppError {
  constructor(code: string, message: string, statusCode: number = 500) {
    super(message, statusCode, code);
  }
}
