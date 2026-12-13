import request from 'supertest';
import app from '../src/app';

describe('Health Endpoint', () => {
  describe('GET /api/v1/health', () => {
    it('should return 200 and health status', async () => {
      const response = await request(app).get('/api/v1/health');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('message', 'NetTimeSystems API is running');
      expect(response.body).toHaveProperty('data');
      expect(response.body.data).toHaveProperty('timestamp');
      expect(response.body.data).toHaveProperty('environment');
    });

    it('should include database status in response', async () => {
      const response = await request(app).get('/api/v1/health');

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveProperty('database');
      expect(response.body.data.database).toHaveProperty('connected');
      expect(typeof response.body.data.database.connected).toBe('boolean');
    });
  });
});
