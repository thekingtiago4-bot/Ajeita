import { HttpStatus, Injectable } from '@nestjs/common';
import {
  answerChangeOrderSchema,
  type BookingDto,
  type BookingStatus,
  calculatePrice,
  canReduceStage,
  createChangeOrderSchema,
  DEFAULT_FEE_POLICY,
  disputeStageSchema,
  payStagesSchema,
  stageActionsFor,
  type StageAction,
  workDayOf,
} from '@ajeita/shared';
import { Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { BookingsService } from './bookings.service.js';
import { OPEN_FOR_CHANGES, OPEN_FOR_STAGES } from './multiday.mapper.js';

type Tx = Prisma.TransactionClient;
type Role = 'CLIENT' | 'PROFESSIONAL';

const notFound = () =>
  new AppError('BOOKING_NOT_FOUND', 'Agendamento não encontrado.', HttpStatus.NOT_FOUND);
const conflict = (code: string, message: string) =>
  new AppError(code, message, HttpStatus.CONFLICT);

/**
 * Multi-day jobs (PRODUCT §13, DEC-037): per-stage payment (sandbox, DEC-028), start/deliver,
 * confirm or dispute, daily check-in/out and change orders. Every write takes the booking lock;
 * the booking status follows the stages (BookingsService.syncStaged).
 */
@Injectable()
export class StagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Loads a multi-day booking for a participant (others → 404, like every booking route). */
  private async staged(userId: string, id: string, need?: Role) {
    const b = await this.bookings.load(id);
    if (!b) throw notFound();
    const role = this.bookings.roleOf(b, userId);
    if (need && role !== need) throw notFound();
    if (b.workDays === null)
      throw conflict('NOT_STAGED', 'Este agendamento não é um serviço por etapas.');
    return { b, role };
  }

  private lock(tx: Tx, id: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + id}))`;
  }

  /** Re-reads the stages under the lock and checks the action is allowed right now. */
  private async stageFor(
    tx: Tx,
    bookingId: string,
    stageId: string,
    role: Role,
    action: StageAction,
  ) {
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        status: true,
        stages: { select: { id: true, seq: true, status: true, title: true } },
      },
    });
    const stage = b.stages.find((s) => s.id === stageId);
    if (!stage)
      throw new AppError('STAGE_NOT_FOUND', 'Etapa não encontrada.', HttpStatus.NOT_FOUND);
    const allowed = stageActionsFor(stage, b.stages, role, OPEN_FOR_STAGES.includes(b.status));
    if (!allowed.includes(action)) {
      if (action === 'START' && stage.status === 'PAID')
        throw conflict('STAGE_OUT_OF_ORDER', 'Termine a etapa anterior antes de começar esta.');
      throw conflict('STAGE_INVALID_STATE', 'Esta ação não é possível nesta etapa agora.');
    }
    return stage;
  }

  private hint(b: { clientId: string; professional: { userId: string } }, id: string) {
    this.realtime.emitToUser(b.clientId, 'booking.updated', { bookingId: id });
    this.realtime.emitToUser(b.professional.userId, 'booking.updated', { bookingId: id });
  }

  private async after(
    b: NonNullable<Awaited<ReturnType<BookingsService['load']>>>,
    before: BookingStatus,
    after: BookingStatus,
    actor: Role | 'SYSTEM',
  ) {
    if (after !== before) await this.bookings.announce(b.id, after, actor);
    else this.hint(b, b.id);
  }

  // ───── Client: pay, confirm, dispute ─────

  /** Pays one stage, or every unpaid stage at once. Sandbox capture held until the stage is confirmed. */
  async pay(
    userId: string,
    id: string,
    input: z.output<typeof payStagesSchema>,
  ): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'CLIENT');
    let status: BookingStatus = b.status;
    const paid: string[] = [];
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const fresh = await tx.booking.findUniqueOrThrow({
        where: { id },
        select: {
          status: true,
          stages: {
            where: { status: 'PENDING_PAYMENT', ...(input.stageId ? { id: input.stageId } : {}) },
            select: { id: true, title: true, priceCents: true, clientFeeCents: true },
          },
        },
      });
      if (!OPEN_FOR_CHANGES.includes(fresh.status))
        throw conflict('BOOKING_INVALID_TRANSITION', 'Este serviço não aceita pagamentos agora.');
      if (fresh.stages.length === 0) {
        // Repeated tap on an already paid stage: idempotent; unknown stage: 404.
        if (input.stageId) {
          const exists = await tx.bookingStage.count({
            where: { id: input.stageId, bookingId: id },
          });
          if (!exists)
            throw new AppError('STAGE_NOT_FOUND', 'Etapa não encontrada.', HttpStatus.NOT_FOUND);
        }
        return;
      }
      const now = new Date();
      for (const s of fresh.stages) {
        await tx.payment.create({
          data: {
            bookingId: id,
            stageId: s.id,
            provider: 'sandbox',
            method: input.method,
            amountCents: s.priceCents + s.clientFeeCents,
            status: 'CAPTURED',
            idempotencyKey: `stage:${s.id}:capture`,
          },
        });
        const res = await tx.bookingStage.updateMany({
          where: { id: s.id, status: 'PENDING_PAYMENT' },
          data: { status: 'PAID', paidAt: now },
        });
        if (res.count !== 1)
          throw conflict('BOOKING_STATE_CHANGED', 'O serviço mudou. Atualize a tela.');
        paid.push(s.title);
      }
      status = await this.bookings.syncStaged(tx, id, 'CLIENT', userId);
    });
    if (paid.length > 0) {
      if (status !== b.status) await this.bookings.announce(id, status, 'SYSTEM');
      else {
        this.hint(b, id);
        await this.notifications.notify(
          b.professional.userId,
          {
            type: 'STAGE_PAID',
            clientName: b.client.name?.split(' ')[0] ?? 'O cliente',
            stage: paid[0] ?? '',
            all: paid.length > 1,
          },
          { screen: 'booking', id },
        );
      }
    }
    return this.bookings.get(userId, id);
  }

  async confirmStage(userId: string, id: string, stageId: string): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'CLIENT');
    let status: BookingStatus = b.status;
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      await this.stageFor(tx, id, stageId, 'CLIENT', 'CONFIRM');
      await tx.bookingStage.update({
        where: { id: stageId },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      status = await this.bookings.syncStaged(tx, id, 'CLIENT', userId);
    });
    await this.after(b, b.status, status, 'CLIENT');
    return this.bookings.get(userId, id);
  }

  /** Contest one delivered stage; payment stays held and the rest of the job goes on. */
  async dispute(
    userId: string,
    id: string,
    stageId: string,
    input: z.output<typeof disputeStageSchema>,
  ): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'CLIENT');
    let title = '';
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const stage = await this.stageFor(tx, id, stageId, 'CLIENT', 'DISPUTE');
      title = stage.title;
      await tx.bookingStage.update({ where: { id: stageId }, data: { status: 'DISPUTED' } });
      await tx.dispute.create({
        data: {
          bookingId: id,
          stageId,
          openedById: userId,
          reason: 'STAGE',
          description: input.reason,
        },
      });
    });
    this.hint(b, id);
    await this.notifications.notify(
      b.professional.userId,
      {
        type: 'STAGE_DISPUTED',
        clientName: b.client.name?.split(' ')[0] ?? 'O cliente',
        stage: title,
      },
      { screen: 'booking', id },
    );
    return this.bookings.get(userId, id);
  }

  // ───── Professional: start, deliver, check-in/out ─────

  async start(userId: string, id: string, stageId: string): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'PROFESSIONAL');
    let status: BookingStatus = b.status;
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      await this.stageFor(tx, id, stageId, 'PROFESSIONAL', 'START');
      await tx.bookingStage.update({
        where: { id: stageId },
        data: { status: 'IN_PROGRESS', startedAt: new Date() },
      });
      status = await this.bookings.syncStaged(tx, id, 'PROFESSIONAL', userId);
    });
    await this.after(b, b.status, status, 'PROFESSIONAL');
    return this.bookings.get(userId, id);
  }

  async deliver(userId: string, id: string, stageId: string): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'PROFESSIONAL');
    let title = '';
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const stage = await this.stageFor(tx, id, stageId, 'PROFESSIONAL', 'DELIVER');
      title = stage.title;
      await tx.bookingStage.update({
        where: { id: stageId },
        data: { status: 'AWAITING_CONFIRMATION', deliveredAt: new Date() },
      });
      await this.bookings.syncStaged(tx, id, 'PROFESSIONAL', userId);
    });
    // One notification per delivery (the stage copy covers the booking awaiting confirmation too).
    this.hint(b, id);
    await this.notifications.notify(
      b.clientId,
      { type: 'STAGE_DELIVERED', proName: b.professional.displayName, stage: title },
      { screen: 'booking', id },
    );
    return this.bookings.get(userId, id);
  }

  /** One check-in per São Paulo work day, only while a stage is running. */
  async checkIn(userId: string, id: string): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'PROFESSIONAL');
    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const running = await tx.bookingStage.count({
        where: { bookingId: id, status: 'IN_PROGRESS' },
      });
      const fresh = await tx.booking.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (running === 0 || !OPEN_FOR_STAGES.includes(fresh.status))
        throw conflict('NO_STAGE_RUNNING', 'Comece uma etapa antes de registrar a chegada.');
      try {
        await tx.workSession.create({
          data: { bookingId: id, day: new Date(`${workDayOf(now)}T00:00:00Z`), checkInAt: now },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw conflict('ALREADY_CHECKED_IN', 'A chegada de hoje já foi registrada.');
        throw e;
      }
    });
    this.hint(b, id);
    return this.bookings.get(userId, id);
  }

  async checkOut(userId: string, id: string): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'PROFESSIONAL');
    const now = new Date();
    const res = await this.prisma.db.workSession.updateMany({
      where: { bookingId: id, day: new Date(`${workDayOf(now)}T00:00:00Z`), checkOutAt: null },
      data: { checkOutAt: now },
    });
    if (res.count !== 1)
      throw conflict('NOT_CHECKED_IN', 'Registre a chegada de hoje antes da saída.');
    this.hint(b, id);
    return this.bookings.get(userId, id);
  }

  // ───── Change orders ─────

  async proposeChange(
    userId: string,
    id: string,
    input: z.output<typeof createChangeOrderSchema>,
  ): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'PROFESSIONAL');
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const fresh = await tx.booking.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (!OPEN_FOR_CHANGES.includes(fresh.status))
        throw conflict('CHANGE_NOT_ALLOWED', 'Não é possível propor aditivo agora.');
      if (input.deltaCents < 0) {
        const target = await tx.bookingStage.findFirst({
          where: { id: input.targetStageId, bookingId: id },
          select: { status: true, priceCents: true },
        });
        if (!target || !canReduceStage(target, input.deltaCents))
          throw conflict(
            'STAGE_NOT_REDUCIBLE',
            'Só dá para reduzir uma etapa que ainda não começou, e ela precisa continuar valendo pelo menos R$ 10.',
          );
      }
      try {
        await tx.changeOrder.create({
          data: {
            bookingId: id,
            description: input.description,
            deltaCents: input.deltaCents,
            extraDays: input.extraDays,
            targetStageId: input.deltaCents < 0 ? (input.targetStageId ?? null) : null,
          },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw conflict('CHANGE_PENDING', 'Já existe um aditivo aguardando o cliente.');
        throw e;
      }
    });
    this.hint(b, id);
    await this.notifications.notify(
      b.clientId,
      {
        type: 'CHANGE_ORDER_PROPOSED',
        proName: b.professional.displayName,
        deltaCents: input.deltaCents,
        extraDays: input.extraDays,
      },
      { screen: 'booking', id },
    );
    return this.bookings.get(userId, id);
  }

  /**
   * Client answers a change order (compare-and-set: one answer wins). Approved: more scope becomes
   * a new unpaid stage; less scope lowers a stage not started (refunding the difference if paid).
   */
  async answerChange(
    userId: string,
    id: string,
    changeId: string,
    input: z.output<typeof answerChangeOrderSchema>,
  ): Promise<BookingDto> {
    const { b } = await this.staged(userId, id, 'CLIENT');
    await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const co = await tx.changeOrder.findFirst({ where: { id: changeId, bookingId: id } });
      if (!co)
        throw new AppError('CHANGE_NOT_FOUND', 'Aditivo não encontrado.', HttpStatus.NOT_FOUND);
      const won = await tx.changeOrder.updateMany({
        where: { id: changeId, status: 'PROPOSED' },
        data: { status: input.approve ? 'APPROVED' : 'REJECTED', answeredAt: new Date() },
      });
      if (won.count !== 1)
        throw conflict('CHANGE_ALREADY_ANSWERED', 'Este aditivo já foi respondido.');
      if (!input.approve) return;
      const fresh = await tx.booking.findUniqueOrThrow({
        where: { id },
        select: {
          status: true,
          professional: { select: { proPlanUntil: true } },
          category: { select: { commissionBps: true } },
        },
      });
      if (!OPEN_FOR_CHANGES.includes(fresh.status))
        throw conflict(
          'CHANGE_NOT_ALLOWED',
          'O serviço mudou e o aditivo não pode mais ser aplicado.',
        );
      const policy = { ...DEFAULT_FEE_POLICY, commissionBps: fresh.category.commissionBps };
      const proPlan =
        !!fresh.professional.proPlanUntil && fresh.professional.proPlanUntil > new Date();
      if (co.deltaCents > 0) {
        const last = await tx.bookingStage.aggregate({
          where: { bookingId: id },
          _max: { seq: true },
        });
        const p = calculatePrice(co.deltaCents, policy, { proPlan });
        await tx.bookingStage.create({
          data: {
            bookingId: id,
            seq: (last._max.seq ?? 0) + 1,
            title: `Aditivo: ${co.description.length > 44 ? `${co.description.slice(0, 43)}…` : co.description}`,
            days: co.extraDays,
            priceCents: p.serviceCents,
            clientFeeCents: p.clientFeeCents,
            commissionCents: p.commissionCents,
            changeOrderId: co.id,
          },
        });
      } else {
        const target = await tx.bookingStage.findFirst({
          where: { id: co.targetStageId ?? '', bookingId: id },
          select: { id: true, status: true, priceCents: true, clientFeeCents: true },
        });
        if (!target || !canReduceStage(target, co.deltaCents))
          throw conflict(
            'STAGE_NOT_REDUCIBLE',
            'Esta etapa já começou: o aditivo não pode mais ser aplicado.',
          );
        const p = calculatePrice(target.priceCents + co.deltaCents, policy, { proPlan });
        const refund = target.priceCents + target.clientFeeCents - p.totalCents;
        await tx.bookingStage.update({
          where: { id: target.id },
          data: {
            priceCents: p.serviceCents,
            clientFeeCents: p.clientFeeCents,
            commissionCents: p.commissionCents,
          },
        });
        if (target.status === 'PAID' && refund > 0) {
          // The stage price drops, so the refund lives on the payment (the stage keeps its new total).
          await this.bookings.refundStagePayment(tx, target.id, refund);
        }
      }
      if (co.extraDays > 0)
        await tx.booking.update({ where: { id }, data: { workDays: { increment: co.extraDays } } });
      await this.bookings.recomputeTotals(tx, id);
      await this.bookings.syncStaged(tx, id, 'CLIENT', userId);
    });
    this.hint(b, id);
    await this.notifications.notify(
      b.professional.userId,
      {
        type: 'CHANGE_ORDER_ANSWERED',
        clientName: b.client.name?.split(' ')[0] ?? 'O cliente',
        approved: input.approve,
      },
      { screen: 'booking', id },
    );
    return this.bookings.get(userId, id);
  }
}
