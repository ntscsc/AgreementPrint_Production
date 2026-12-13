import { ActorType, Prisma } from '@prisma/client';
import prisma from '../config/database';
import logger from '../utils/logger';

type Tx = Prisma.TransactionClient;

export interface ActivityEntry {
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/**
 * Append-only operational audit trail.
 * Inside a transaction pass `tx` so the log entry commits atomically with the change.
 * Outside a transaction, logging failures never break the business operation.
 */
export const activityLog = {
  async record(entry: ActivityEntry, tx?: Tx): Promise<void> {
    const data = {
      actorType: entry.actorType,
      actorId: entry.actorId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
      ipAddress: entry.ipAddress ?? null,
    };
    if (tx) {
      await tx.activityLog.create({ data });
      return;
    }
    try {
      await prisma.activityLog.create({ data });
    } catch (error) {
      logger.error('Failed to write activity log', error);
    }
  },

  async list(filter: {
    entityType?: string;
    entityId?: string;
    action?: string;
    actorType?: ActorType;
    skip: number;
    take: number;
  }) {
    const where: Prisma.ActivityLogWhereInput = {
      entityType: filter.entityType,
      entityId: filter.entityId,
      action: filter.action,
      actorType: filter.actorType,
    };
    const [items, total] = await prisma.$transaction([
      prisma.activityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
      }),
      prisma.activityLog.count({ where }),
    ]);
    return { items, total };
  },
};
