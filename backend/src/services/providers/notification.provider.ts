import logger from '../../utils/logger';

export interface OutboundNotification {
  channel: 'EMAIL' | 'SMS';
  to: string;
  title: string;
  message: string;
}

/**
 * Outbound notification delivery (email / SMS). WhatsApp is intentionally not supported.
 */
export interface NotificationSender {
  /** Channels this sender can deliver. Notifications on other channels are SKIPPED. */
  supports(channel: 'EMAIL' | 'SMS'): boolean;
  send(notification: OutboundNotification): Promise<void>;
}

/**
 * Default sender: delivers nothing externally (no email/SMS credentials configured).
 * Notifications are still recorded in-app and their outbound status is SKIPPED.
 */
export class LoggingNotificationSender implements NotificationSender {
  supports(): boolean {
    return false;
  }

  async send(notification: OutboundNotification): Promise<void> {
    logger.info(`[notification:${notification.channel}] ${notification.title}`);
  }
}
