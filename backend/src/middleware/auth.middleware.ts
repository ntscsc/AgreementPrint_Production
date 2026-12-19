import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { AppError } from '../utils/app-error';

/**
 * Customer authentication middleware
 * Verifies JWT access token and attaches customer to request
 */
export const requireCustomerAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('NO_TOKEN', 'No authentication token provided', 401);
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    const authService = new AuthService();
    const customer = await authService.verifyAccessToken(token);

    // Attach customer to request
    req.customer = customer;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Optional customer authentication middleware
 * Attaches customer if token is present but doesn't fail if missing
 */
export const optionalCustomerAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const authService = new AuthService();
      const customer = await authService.verifyAccessToken(token);
      req.customer = customer;
    }

    next();
  } catch {
    // Invalid or expired token - continue without customer
    next();
  }
};
