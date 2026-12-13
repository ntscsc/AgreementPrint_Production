import prisma from '../config/database';
import { NotFoundError } from '../utils/AppError';
import { activityLog } from './activity-log.service';

export const trackingUrlService = {
  async update(orderId: string, trackingUrl: string | null, adminId: string, ipAddress?: string) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, trackingUrl: true },
      });
      if (!order) throw new NotFoundError('Order not found');
      if (order.trackingUrl === trackingUrl) return order;
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { trackingUrl },
        select: { id: true, trackingUrl: true },
      });
      await activityLog.record(
        {
          actorType: 'ADMIN',
          actorId: adminId,
          action:
            trackingUrl === null
              ? 'TRACKING_URL_REMOVED'
              : order.trackingUrl
                ? 'TRACKING_URL_UPDATED'
                : 'TRACKING_URL_ADDED',
          entityType: 'ORDER',
          entityId: orderId,
          metadata: {
            operation: trackingUrl === null ? 'REMOVED' : order.trackingUrl ? 'UPDATED' : 'ADDED',
          },
          ipAddress,
        },
        tx
      );
      return updated;
    });
  },
};
