import { Request, Response, NextFunction, RequestHandler } from 'express';

/** Wrap an async route handler so rejections reach the centralized error handler. */
export const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };
