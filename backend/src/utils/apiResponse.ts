import { Response } from 'express';
import { ApiResponse, ApiErrorResponse } from '../types';

/**
 * Success response helper
 */
export const successResponse = <T = unknown>(
  res: Response,
  message: string,
  data?: T,
  statusCode: number = 200,
): Response<ApiResponse<T>> => {
  const response: ApiResponse<T> = {
    success: true,
    message,
  };

  if (data !== undefined) {
    response.data = data;
  }

  return res.status(statusCode).json(response);
};

/**
 * Error response helper
 */
export const errorResponse = (
  res: Response,
  message: string,
  code: string = 'INTERNAL_ERROR',
  statusCode: number = 500,
  details?: unknown,
): Response<ApiErrorResponse> => {
  const response: ApiErrorResponse = {
    success: false,
    message,
    error: {
      code,
    },
  };

  if (details) {
    response.error.details = details;
  }

  return res.status(statusCode).json(response);
};
