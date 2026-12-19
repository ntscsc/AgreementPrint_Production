import prisma from '../config/database';
import config from '../config/env';
import { HealthCheckData } from '../types';

export class HealthService {
  private pending?: Promise<boolean>;

  constructor(private readonly timeoutMs = 2000) {}

  getLivenessStatus(): HealthCheckData {
    return { timestamp: new Date().toISOString(), environment: config.nodeEnv };
  }

  async getHealthStatus(): Promise<HealthCheckData> {
    return {
      ...this.getLivenessStatus(),
      database: { connected: await this.checkDatabase() },
    };
  }

  private checkDatabase(): Promise<boolean> {
    if (this.pending) return this.pending;
    // The HTTP deadline cannot cancel a Prisma query. Keep its slot occupied
    // until the actual query settles, even after returning an unavailable result.
    const query = Promise.resolve()
      .then(() => prisma.$queryRaw`SELECT 1`)
      .then(
        () => true,
        () => false,
      );
    const bounded = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), this.timeoutMs);
      void query.then((connected) => {
        clearTimeout(timer);
        resolve(connected);
        if (this.pending === bounded) this.pending = undefined;
      });
    });
    this.pending = bounded;
    return bounded;
  }
}

export default new HealthService();
