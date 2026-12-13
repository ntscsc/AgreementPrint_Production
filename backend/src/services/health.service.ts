import prisma from '../config/database';
import config from '../config/env';
import { assertSchemaReady } from '../config/schema-readiness';
import { HealthCheckData } from '../types';

/**
 * Health check service
 */
export class HealthService {
  /**
   * Get health status
   */
  async getHealthStatus(): Promise<HealthCheckData> {
    const healthData: HealthCheckData = {
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
    };

    // Check database connectivity
    try {
      await assertSchemaReady(prisma);
      healthData.database = {
        connected: true,
      };
    } catch (error) {
      healthData.database = {
        connected: false,
      };
    }

    return healthData;
  }
}

export default new HealthService();
