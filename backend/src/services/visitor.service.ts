import { createHmac } from 'crypto';
import prisma from '../config/database';
import config from '../config/env';

export const istDay = (now = new Date()): string =>
  new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export const anonymousHash = (value: string): string =>
  createHmac('sha256', config.jwtSecret).update(`visitor-v1:${value}`).digest('hex');

export async function recordVisitor(visitorId: string, now = new Date()): Promise<void> {
  const day = istDay(now);
  await prisma.$transaction([
    prisma.dailyVisitor.createMany({
      data: [{ day, visitorHash: anonymousHash(`${day}:${visitorId}`) }],
      skipDuplicates: true,
    }),
    prisma.$executeRaw`
      INSERT INTO visitor_activity (hash, seen) VALUES (${anonymousHash('browser:' + visitorId)}, ${now})
      ON CONFLICT (hash) DO UPDATE SET seen = EXCLUDED.seen
      WHERE visitor_activity.seen < EXCLUDED.seen - interval '55 seconds'`,
  ]);
}

export async function visitorMetrics(now = new Date()) {
  const previous = istDay(new Date(now.getTime() - 86400000));
  const [today, yesterday, allTime, onlineNow] = await Promise.all([
    dailyVisitorCount(now),
    prisma.dailyVisitor.count({ where: { day: previous } }),
    prisma.visitorActivity.count(),
    prisma.visitorActivity.count({
      where: { seen: { gt: new Date(now.getTime() - 300000), lte: now } },
    }),
  ]);
  return { today, yesterday, allTime, onlineNow };
}

export async function dailyVisitorCount(now = new Date()): Promise<number> {
  return prisma.dailyVisitor.count({ where: { day: istDay(now) } });
}
