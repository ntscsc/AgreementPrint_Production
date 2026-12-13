import { Request, Response, NextFunction } from 'express';
import { successResponse } from '../utils/apiResponse';
import healthService from '../services/health.service';

/**
 * Health check endpoint
 * GET /api/v1/health
 */
export const healthCheck = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const healthData = await healthService.getHealthStatus();

    successResponse(res, 'NetTimeSystems API is running', healthData);
  } catch (error) {
    next(error);
  }
};

/**
 * Readiness check endpoint (for load balancers / orchestrators)
 * GET /api/v1/health/ready
 */
export const readinessCheck = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const healthData = await healthService.getHealthStatus();
    if (!healthData.database?.connected) {
      res.status(503).json({
        success: false,
        message: 'Service not ready',
        error: { code: 'NOT_READY', details: healthData },
      });
      return;
    }
    successResponse(res, 'Service ready', healthData);
  } catch (error) {
    next(error);
  }
};
