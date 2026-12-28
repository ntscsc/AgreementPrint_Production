import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { randomUUID } from 'crypto';
import { signAccessToken } from '../src/utils/token.util';
import { istDay, recordVisitor, dailyVisitorCount, visitorMetrics } from '../src/services/visitor.service';

describe('anonymous visitor tracking', () => {
  afterAll(async () => prisma.$disconnect());
  it('uses IST midnight independently of server timezone', () => {
    expect(istDay(new Date('2026-12-13T18:29:59Z'))).toBe('2026-12-13');
    expect(istDay(new Date('2026-12-13T18:30:00Z'))).toBe('2026-12-14');
  });
  it('protects statistics with existing admin authentication', async () => {
    expect((await request(app).get('/api/v1/admin/dashboard/visitors')).status).toBe(401);
  });
  it('rejects a valid customer token for visitor statistics', async () => {
    const token = signAccessToken({ role: 'customer', type: 'access', customerId: randomUUID() });
    expect(
      (
        await request(app)
          .get('/api/v1/admin/dashboard/visitors')
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(403);
  });
  it.each(['/admin', '/admin/login', '/api/v1/health', '/health'])(
    'ignores nonpublic activity %s',
    async (path) => {
      const spy = jest.spyOn(prisma.dailyVisitor, 'createMany');
      try {
        expect(
          (
            await request(app)
              .post('/api/v1/analytics/visit')
              .set('Origin', 'http://localhost:3000')
              .set('User-Agent', 'Mozilla/5.0')
              .send({ visitorId: randomUUID(), path })
          ).status,
        ).toBe(204);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    },
  );
  it('ignores bots and rejects invalid input or missing origin', async () => {
    const spy = jest.spyOn(prisma.dailyVisitor, 'createMany');
    try {
      const body = { visitorId: randomUUID(), path: '/' };
      expect(
        (
          await request(app)
            .post('/api/v1/analytics/visit')
            .set('Origin', 'http://localhost:3000')
            .set('User-Agent', 'Googlebot')
            .send(body)
        ).status,
      ).toBe(204);
      expect((await request(app).post('/api/v1/analytics/visit').send(body)).status).toBe(400);
      expect(
        (
          await request(app)
            .post('/api/v1/analytics/visit')
            .set('Origin', 'http://localhost:3000')
            .send({ ...body, visitorId: 'bad' })
        ).status,
      ).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
  it('isolates storage failure from browsing and other routes', async () => {
    const spy = jest
      .spyOn(prisma, '$transaction')
      .mockRejectedValueOnce(new Error('offline'));
    try {
      expect(
        (
          await request(app)
            .post('/api/v1/analytics/visit')
            .set('Origin', 'http://localhost:3000')
            .set('User-Agent', 'Mozilla/5.0')
            .send({ visitorId: randomUUID(), path: '/' })
        ).status,
      ).toBe(503);
      expect((await request(app).get('/api/v1/admin/dashboard/visitors')).status).toBe(401);
    } finally {
      spy.mockRestore();
    }
  });
  it('limits repeated tracking requests', async () => {
    const spy = jest.spyOn(prisma.dailyVisitor, 'createMany').mockResolvedValue({ count: 0 });
    try {
      const results = await Promise.all(
        Array.from({ length: 35 }, () =>
          request(app)
            .post('/api/v1/analytics/visit')
            .set('Origin', 'http://localhost:3000')
            .set('User-Agent', 'Mozilla/5.0')
            .send({ visitorId: randomUUID(), path: '/' }),
        ),
      );
      expect(results.some((r) => r.status === 503)).toBe(true);
      expect(spy.mock.calls.length).toBeLessThanOrEqual(30);
    } finally {
      spy.mockRestore();
    }
  });
});

const integration =
  process.env.TEST_DATABASE_URL === process.env.DATABASE_URL ? describe : describe.skip;
integration('visitor persistence in explicitly isolated PostgreSQL', () => {
  afterAll(async () => prisma.$disconnect());
  it('counts first visit once, deduplicates concurrent requests, counts a new IST day', async () => {
    const id = randomUUID();
    const before = new Date('2098-01-01T18:29:59Z');
    const after = new Date('2098-01-01T18:30:00Z');
    const first = await dailyVisitorCount(before),
      second = await dailyVisitorCount(after);
    const initial = await visitorMetrics(before);
    await recordVisitor(id, before);
    expect(await dailyVisitorCount(before)).toBe(first + 1);
    await Promise.all(Array.from({ length: 15 }, () => recordVisitor(id, before)));
    expect(await dailyVisitorCount(before)).toBe(first + 1);
    await recordVisitor(id, after);
    expect(await visitorMetrics(after)).toEqual({
      today: second + 1,
      yesterday: first + 1,
      allTime: initial.allTime + 1,
      onlineNow: initial.onlineNow + 1,
    });
    const expired = new Date(after.getTime() + 300000);
    expect((await visitorMetrics(expired)).onlineNow).toBe(0);
  });
  it('serves real statistics to an active admin and shows outages without a count', async () => {
    const admin = {
      id: randomUUID(),
      email: 'visitor-admin@example.test',
      passwordHash: 'unused',
      fullName: 'Synthetic Admin',
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const lookup = jest.spyOn(prisma.admin, 'findUnique').mockResolvedValue(admin);
    const token = signAccessToken({ role: 'admin', type: 'access', adminId: admin.id });
    const response = await request(app)
      .get('/api/v1/admin/dashboard/visitors')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.count).toBe(await dailyVisitorCount());
    const spy = jest
      .spyOn(prisma.dailyVisitor, 'count')
      .mockRejectedValueOnce(new Error('offline'));
    try {
      const failed = await request(app)
        .get('/api/v1/admin/dashboard/visitors')
        .set('Authorization', `Bearer ${token}`);
      expect(failed.status).toBe(503);
      expect(failed.body.data).toBeUndefined();
    } finally {
      spy.mockRestore();
      lookup.mockRestore();
    }
  });
});
