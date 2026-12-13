import { createHmac } from 'crypto';
import prisma from '../config/database';
import config from '../config/env';

export const istDay = (now = new Date()): string =>
  new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export const anonymousHash = (value: string): string =>
  createHmac('sha256', config.jwtSecret).update(`visitor-v1:${value}`).digest('hex');

export async function recordVisitor(visitorId: string, now = new Date()): Promise<void> {
  const day = istDay(now);
  // One indexed atomic INSERT ... ON CONFLICT DO NOTHING, including concurrent tabs.
  // Daily hashes prevent linking a browser's activity across reporting days.
  await prisma.dailyVisitor.createMany({
    data: [{ day, visitorHash: anonymousHash(`${day}:${visitorId}`) }],
    skipDuplicates: true,
  });
}

export async function dailyVisitorCount(now = new Date()): Promise<number> {
  return prisma.dailyVisitor.count({ where: { day: istDay(now) } });
}
