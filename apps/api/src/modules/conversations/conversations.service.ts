import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type ConversationDto,
  maskContactInfo,
  type MessageDto,
  type MessagePageDto,
} from '@ajeita/shared';
import { AppError } from '../../common/app-error.js';
import { encryptField } from '../../common/encryption.js';
import { ENV, type Env } from '../../config/env.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

/** Bookings in these statuses unlock contact details between the two parties (PRODUCT §4.6). */
const PAID = [
  'CONFIRMED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'COMPLETED',
  'DISPUTED',
  'RESOLVED',
] as const;
const PAGE = 30;

const notFound = () =>
  new AppError('CONVERSATION_NOT_FOUND', 'Conversa não encontrada.', HttpStatus.NOT_FOUND);

/**
 * Conversations link a client and a professional around a request (one per proposal) or a direct
 * package booking. `conversations.professional_id` stores the professional's USER id (DEC-031).
 */
@Injectable()
export class ConversationsService {
  private readonly encKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    @Inject(ENV) env: Env,
  ) {
    this.encKey = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
  }

  /** Idempotent: the conversation for a (request, professional) pair. */
  async ensureForRequest(requestId: string, clientId: string, proUserId: string): Promise<string> {
    const db = this.prisma.db;
    const c = await db.conversation.upsert({
      where: { requestId_professionalId: { requestId, professionalId: proUserId } },
      create: { requestId, clientId, professionalId: proUserId },
      update: {},
      select: { id: true },
    });
    return c.id;
  }

  /** Conversation for a booking: reuse the request conversation, or create one for package bookings. */
  async ensureForBooking(bookingId: string): Promise<string> {
    const db = this.prisma.db;
    const b = await db.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { requestId: true, clientId: true, professional: { select: { userId: true } } },
    });
    if (b.requestId) {
      const id = await this.ensureForRequest(b.requestId, b.clientId, b.professional.userId);
      await db.conversation.update({ where: { id }, data: { bookingId } });
      return id;
    }
    const existing = await db.conversation.findFirst({
      where: { bookingId },
      select: { id: true },
    });
    if (existing) return existing.id;
    return (
      await db.conversation.create({
        data: { bookingId, clientId: b.clientId, professionalId: b.professional.userId },
        select: { id: true },
      })
    ).id;
  }

  private async loadForUser(userId: string, id: string) {
    const c = await this.prisma.db.conversation.findUnique({
      where: { id },
      select: { id: true, clientId: true, professionalId: true, requestId: true, bookingId: true },
    });
    if (!c || (c.clientId !== userId && c.professionalId !== userId)) throw notFound(); // IDOR-safe
    return c;
  }

  private async contactsUnlocked(c: {
    clientId: string;
    professionalId: string;
    requestId: string | null;
    bookingId: string | null;
  }) {
    const count = await this.prisma.db.booking.count({
      where: {
        clientId: c.clientId,
        professional: { userId: c.professionalId },
        status: { in: [...PAID] },
        OR: [
          ...(c.requestId ? [{ requestId: c.requestId }] : []),
          ...(c.bookingId ? [{ id: c.bookingId }] : []),
        ],
      },
    });
    return count > 0;
  }

  async list(userId: string): Promise<ConversationDto[]> {
    const db = this.prisma.db;
    const rows = await db.conversation.findMany({
      where: { OR: [{ clientId: userId }, { professionalId: userId }] },
      select: {
        id: true,
        clientId: true,
        professionalId: true,
        requestId: true,
        bookingId: true,
        createdAt: true,
        request: { select: { title: true, category: { select: { icon: true } } } },
        booking: {
          select: { package: { select: { title: true } }, category: { select: { icon: true } } },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { body: true, createdAt: true, senderId: true },
        },
      },
      take: 100,
    });
    const userIds = [...new Set(rows.flatMap((r) => [r.clientId, r.professionalId]))];
    const [users, pros, unread] = await Promise.all([
      db.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, avatarUrl: true },
      }),
      db.professionalProfile.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, displayName: true, verifiedAt: true },
      }),
      db.message.groupBy({
        by: ['conversationId'],
        where: {
          conversationId: { in: rows.map((r) => r.id) },
          readAt: null,
          senderId: { not: userId },
        },
        _count: { _all: true },
      }),
    ]);
    const unreadBy = new Map(unread.map((u) => [u.conversationId, u._count._all]));
    const dtos = await Promise.all(
      rows.map(async (r): Promise<ConversationDto> => {
        const viewerRole = r.clientId === userId ? 'CLIENT' : 'PROFESSIONAL';
        const other = viewerRole === 'CLIENT' ? r.professionalId : r.clientId;
        const u = users.find((x) => x.id === other);
        const p = pros.find((x) => x.userId === other);
        const last = r.messages[0];
        return {
          id: r.id,
          viewerRole,
          counterpart:
            viewerRole === 'CLIENT'
              ? {
                  name: p?.displayName ?? u?.name ?? 'Profissional',
                  avatarUrl: u?.avatarUrl ?? null,
                  verified: !!p?.verifiedAt,
                }
              : {
                  name: u?.name?.split(' ')[0] ?? 'Cliente',
                  avatarUrl: u?.avatarUrl ?? null,
                  verified: false,
                },
          subject: {
            title: r.request?.title ?? r.booking?.package?.title ?? 'Serviço',
            categoryIcon: r.request?.category.icon ?? r.booking?.category.icon ?? 'Wrench',
            requestId: r.requestId,
            bookingId: r.bookingId,
          },
          contactsUnlocked: await this.contactsUnlocked(r),
          lastMessage: last
            ? {
                body: last.body ?? '',
                createdAt: last.createdAt.toISOString(),
                mine: last.senderId === userId,
              }
            : null,
          unreadCount: unreadBy.get(r.id) ?? 0,
          updatedAt: (last?.createdAt ?? r.createdAt).toISOString(),
        };
      }),
    );
    return dtos.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(userId: string, id: string): Promise<ConversationDto> {
    await this.loadForUser(userId, id);
    const found = (await this.list(userId)).find((c) => c.id === id);
    if (!found) throw notFound();
    return found;
  }

  private toDto(
    m: {
      id: string;
      conversationId: string;
      senderId: string | null;
      kind: string;
      body: string | null;
      wasMasked: boolean;
      createdAt: Date;
      readAt: Date | null;
    },
    userId: string,
    clientId: string,
  ): MessageDto {
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderRole: m.senderId === null ? null : m.senderId === clientId ? 'CLIENT' : 'PROFESSIONAL',
      mine: m.senderId === userId,
      kind: m.kind === 'SYSTEM' ? 'SYSTEM' : 'TEXT',
      body: m.body ?? '',
      masked: m.wasMasked,
      createdAt: m.createdAt.toISOString(),
      readAt: m.readAt?.toISOString() ?? null,
    };
  }

  async messages(userId: string, id: string, before?: string): Promise<MessagePageDto> {
    const c = await this.loadForUser(userId, id);
    const cursorDate = before ? new Date(before) : undefined;
    if (cursorDate && Number.isNaN(cursorDate.getTime()))
      throw new AppError('BAD_CURSOR', 'Página inválida.', HttpStatus.BAD_REQUEST);
    const rows = await this.prisma.db.message.findMany({
      where: { conversationId: id, ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: PAGE + 1,
      // rawBodyEncrypted is never selected here: it exists only for dispute mediation.
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        kind: true,
        body: true,
        wasMasked: true,
        createdAt: true,
        readAt: true,
      },
    });
    const page = rows.slice(0, PAGE);
    return {
      items: page.reverse().map((m) => this.toDto(m, userId, c.clientId)),
      nextCursor: rows.length > PAGE ? (page[0]?.createdAt.toISOString() ?? null) : null,
    };
  }

  async send(userId: string, id: string, text: string): Promise<MessageDto> {
    const c = await this.loadForUser(userId, id);
    const unlocked = await this.contactsUnlocked(c);
    const { text: safe, masked } = unlocked ? { text, masked: false } : maskContactInfo(text);
    const m = await this.prisma.db.message.create({
      data: {
        conversationId: id,
        senderId: userId,
        kind: 'TEXT',
        body: safe,
        wasMasked: masked,
        rawBodyEncrypted: masked ? encryptField(this.encKey, text) : null,
      },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        kind: true,
        body: true,
        wasMasked: true,
        createdAt: true,
        readAt: true,
      },
    });
    const other = userId === c.clientId ? c.professionalId : c.clientId;
    this.realtime.emitToUser(other, 'message', { conversationId: id });
    this.realtime.emitToUser(userId, 'message', { conversationId: id });
    const sender =
      userId === c.clientId
        ? ((
            await this.prisma.db.user.findUnique({ where: { id: userId }, select: { name: true } })
          )?.name?.split(' ')[0] ?? 'Cliente')
        : ((
            await this.prisma.db.professionalProfile.findUnique({
              where: { userId },
              select: { displayName: true },
            })
          )?.displayName ?? 'Profissional');
    // One unread notification per conversation: bursts of messages do not spam the recipient.
    await this.notifications.notify(
      other,
      { type: 'MESSAGE_RECEIVED', from: sender, preview: safe },
      { screen: 'conversation', id },
      `conv:${id}`,
    );
    return this.toDto(m, userId, c.clientId);
  }

  async system(conversationId: string, text: string): Promise<void> {
    const c = await this.prisma.db.conversation.findUnique({
      where: { id: conversationId },
      select: { clientId: true, professionalId: true },
    });
    if (!c) return;
    await this.prisma.db.message.create({
      data: { conversationId, senderId: null, kind: 'SYSTEM', body: text },
    });
    this.realtime.emitToUser(c.clientId, 'message', { conversationId });
    this.realtime.emitToUser(c.professionalId, 'message', { conversationId });
  }

  async markRead(userId: string, id: string): Promise<void> {
    await this.loadForUser(userId, id);
    await this.prisma.db.message.updateMany({
      where: { conversationId: id, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    // Reading the chat also clears its message notification.
    await this.prisma.db.notification.updateMany({
      where: { userId, readAt: null, data: { path: ['collapseKey'], equals: `conv:${id}` } },
      data: { readAt: new Date() },
    });
  }
}
