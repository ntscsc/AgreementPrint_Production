import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import healthService, { HealthService } from '../src/services/health.service';
import * as schema from '../src/config/schema-readiness';

describe('Health probes', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('liveness has no dependency checks and never claims database connectivity', async () => {
    const query = jest.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('Unavailable'));
    const audit = jest
      .spyOn(schema, 'assertSchemaReady')
      .mockRejectedValue(new Error('Unavailable'));
    const response = await request(app).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('NetTimeSystems API is running');
    expect(response.body.data.timestamp).toBeDefined();
    expect(response.body.data.environment).toBeDefined();
    expect(response.body.data).not.toHaveProperty('database');
    expect(query).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it('readiness uses only SELECT 1 and returns 200 on success', async () => {
    const query = jest.spyOn(prisma, '$queryRaw').mockResolvedValue([1]);
    const audit = jest.spyOn(schema, 'assertSchemaReady');
    const response = await request(app).get('/api/v1/health/ready');
    expect(response.status).toBe(200);
    expect(response.body.data.database.connected).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toEqual(['SELECT 1']);
    expect(audit).not.toHaveBeenCalled();
  });

  it('readiness returns 503 without exposing private database errors', async () => {
    jest.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('Private database error'));
    const response = await request(app).get('/api/v1/health/ready');
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('NOT_READY');
    expect(response.body.error.details.database.connected).toBe(false);
    expect(JSON.stringify(response.body)).not.toContain('Private database error');
  });

  it('HTTP readiness times out with 503 while liveness remains available', async () => {
    jest.spyOn(prisma, '$queryRaw').mockImplementation(() => new Promise(() => {}) as never);
    const service = new HealthService(20);
    jest
      .spyOn(healthService, 'getHealthStatus')
      .mockImplementation(() => service.getHealthStatus());
    const response = await request(app).get('/api/v1/health/ready');
    expect(response.status).toBe(503);
    expect(response.body.error.details.database.connected).toBe(false);
    expect((await request(app).get('/api/v1/health')).status).toBe(200);
  });

  it('shares pending queries and holds the slot after timeout until actual settlement', async () => {
    jest.useFakeTimers();
    let settle!: (value: unknown) => void;
    const query = jest
      .spyOn(prisma, '$queryRaw')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            settle = resolve;
          }) as never,
      )
      .mockResolvedValue([1]);
    const service = new HealthService(100);
    const first = service.getHealthStatus();
    const second = service.getHealthStatus();
    await jest.advanceTimersByTimeAsync(100);
    expect((await first).database?.connected).toBe(false);
    expect((await second).database?.connected).toBe(false);
    expect((await service.getHealthStatus()).database?.connected).toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
    settle([]);
    await jest.advanceTimersByTimeAsync(0);
    expect((await service.getHealthStatus()).database?.connected).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });
});
