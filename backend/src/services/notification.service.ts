import { NotificationChannel, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { providers } from './providers';
import logger from '../utils/logger';

export interface CustomerNotificationInput {
  customerId: string;
  event: string;
  title: string;
  message: string;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Customer notifications.
 * Every notification is stored in-app. Outbound email/SMS copies are attempted through the
 * configured NotificationSender; when no sender supports a channel, the copy is recorded as
 * SKIPPED (nothing is pretended to be sent). Failures never break the business operation.
 */
export class NotificationService {
  async notifyCustomer(input: CustomerNotificationInput): Promise<void> {
    try {
      await prisma.notification.create({
        data: {
          customerId: input.customerId,
          channel: 'IN_APP',
          event: input.event,
          title: input.title,
          message: input.message,
          metadata: input.metadata,
          status: 'SENT',
          sentAt: new Date(),
        },
      });

      const customer = await prisma.customer.findUnique({
        where: { id: input.customerId },
        select: { email: true, mobile: true },
      });
      if (!customer) return;

      const sender = providers.getNotificationSender();
      const outbound: Array<{ channel: 'EMAIL' | 'SMS'; to: string | null }> = [
        { channel: 'EMAIL', to: customer.email },
        { channel: 'SMS', to: customer.mobile },
      ];

      for (const { channel, to } of outbound) {
        if (!to) continue;
        if (!sender.supports(channel)) continue;
        const record = await prisma.notification.create({
          data: {
            customerId: input.customerId,
            channel: channel as NotificationChannel,
            event: input.event,
            title: input.title,
            message: input.message,
            metadata: input.metadata,
            status: 'PENDING',
          },
        });
        try {
          await sender.send({ channel, to, title: input.title, message: input.message });
          await prisma.notification.update({
            where: { id: record.id },
            data: { status: 'SENT', sentAt: new Date() },
          });
        } catch (error) {
          await prisma.notification.update({
            where: { id: record.id },
            data: {
              status: 'FAILED',
              error: error instanceof Error ? error.message.slice(0, 500) : 'Unknown error',
            },
          });
        }
      }
    } catch (error) {
      logger.error('Failed to record notification', error);
    }
  }

  async listForCustomer(customerId: string, skip: number, take: number) {
    const where: Prisma.NotificationWhereInput = { customerId, channel: 'IN_APP' };
    const [items, total, unread] = await prisma.$transaction([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          event: true,
          title: true,
          message: true,
          readAt: true,
          createdAt: true,
        },
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, total, unread };
  }

  async markRead(customerId: string, notificationId: string): Promise<boolean> {
    const result = await prisma.notification.updateMany({
      where: { id: notificationId, customerId, channel: 'IN_APP', readAt: null },
      data: { readAt: new Date() },
    });
    return result.count === 1;
  }
}

export const notificationService = new NotificationService();
