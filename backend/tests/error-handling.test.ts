import request from 'supertest';
import app from '../src/app';

describe('Error Handling', () => {
  describe('404 Not Found', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await request(app).get('/api/v1/unknown-route');

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('message');
      expect(response.body.message).toContain('Route not found');
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toHaveProperty('code', 'NOT_FOUND');
    });
  });

  describe('Invalid JSON', () => {
    it('should return 400 for malformed JSON', async () => {
      const response = await request(app)
        .post('/api/v1/health')
        .set('Content-Type', 'application/json')
        .send('invalid json');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('message', 'Invalid JSON format');
      expect(response.body.error).toHaveProperty('code', 'INVALID_JSON');
    });
  });

  describe('Error Response Format', () => {
    it('should have consistent error response structure', async () => {
      const response = await request(app).get('/api/v1/non-existent');

      expect(response.body).toMatchObject({
        success: false,
        message: expect.any(String),
        error: {
          code: expect.any(String),
        },
      });
    });
  });
});
