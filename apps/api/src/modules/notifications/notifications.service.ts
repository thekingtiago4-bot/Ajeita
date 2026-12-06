import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type NotificationDto,
  type NotificationLink,
  type NotificationListDto,
  notificationCopy,
  type NotificationType,
} from '@ajeita/shared';
import { type Prisma } from '@ajeita/db';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { PUSH_PROVIDER, type PushProvider } from './push.provider.js';

type CopyInput = Parameters<typeof notificationCopy>[0];

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('NotificationsService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}

  /**
   * Records an in-app notification, emits a realtime hint and sends a push.
   * Never throws: a notification failure must not undo the business action that caused it.
   * `collapseKey` skips creating a new row while an unread one with the same key exists (e.g. chat bursts).
   */
  async notify(
    userId: string,
    copy: CopyInput,
    link: NotificationLink | null,
    collapseKey?: string,
  ): Promise<void> {
    try {
      const db = this.prisma.db;
      if (collapseKey) {
        const pending = await db.notification.findFirst({
          where: { userId, readAt: null, data: { path: ['collapseKey'], equals: collapseKey } },
          select: { id: true },
        });
        if (pending) {
          this.realtime.emitToUser(userId, 'notification', { id: pending.id });
          return;
        }
      }
      const { title, body } = notificationCopy(copy);
      const data: Prisma.InputJsonObject = {
        link: link ?? null,
        ...(collapseKey ? { collapseKey } : {}),
      };
      const n = await db.notification.create({
        data: { userId, type: copy.type, title, body, data },
      });
      this.realtime.emitToUser(userId, 'notification', { id: n.id });
      const devices = await db.deviceToken.findMany({ where: { userId }, select: { token: true } });
      if (devices.length > 0) {
        await this.push.send({
          to: devices.map((d) => d.token),
          title,
          body,
          data: { notificationId: n.id, link },
        });
      }
    } catch (e) {
      this.logger.error(`notify failed: ${e instanceof Error ? e.name : 'unknown'}`);
    }
  }

  async list(userId: string): Promise<NotificationListDto> {
    const db = this.prisma.db;
    const [rows, unreadCount] = await Promise.all([
      db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      db.notification.count({ where: { userId, readAt: null } }),
    ]);
    const items: NotificationDto[] = rows.map((n) => ({
      id: n.id,
      type: n.type as NotificationType,
      title: n.title,
      body: n.body,
      link: (n.data as { link?: NotificationLink | null } | null)?.link ?? null,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
    return { items, unreadCount };
  }

  async markRead(userId: string, ids?: string[]): Promise<void> {
    await this.prisma.db.notification.updateMany({
      where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
  }

  async registerDevice(userId: string, token: string, platform: string): Promise<void> {
    // A token belongs to the device's current user only (re-login on a shared phone moves it).
    await this.prisma.db.deviceToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, lastSeenAt: new Date() },
    });
  }

  async unregisterDevice(userId: string, token: string): Promise<void> {
    await this.prisma.db.deviceToken.deleteMany({ where: { userId, token } });
  }
}
