import {
  type BookingStatus,
  type ChangeOrderStatus,
  isLiveStage,
  type MultiDayDto,
  STAGE_AUTO_RELEASE_MS,
  stageActionsFor,
  type StageStatus,
  workDayOf,
} from '@ajeita/shared';

/** Rows loaded with the booking (see BookingsService.load). */
export interface StageRow {
  id: string;
  seq: number;
  title: string;
  days: number;
  priceCents: number;
  clientFeeCents: number;
  commissionCents: number;
  status: StageStatus;
  changeOrderId: string | null;
  paidAt: Date | null;
  startedAt: Date | null;
  deliveredAt: Date | null;
  refundedCents: number;
}
export interface SessionRow {
  day: Date;
  checkInAt: Date;
  checkOutAt: Date | null;
}
export interface ChangeOrderRow {
  id: string;
  status: ChangeOrderStatus;
  description: string;
  deltaCents: number;
  extraDays: number;
  createdAt: Date;
  answeredAt: Date | null;
  targetStage: { title: string } | null;
}

/** Booking statuses in which stages still move (paid work may happen). */
export const OPEN_FOR_STAGES: BookingStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
];
export const OPEN_FOR_CHANGES: BookingStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'];

export function toMultiDayDto(
  b: {
    status: BookingStatus;
    workDays: number;
    stages: StageRow[];
    sessions: SessionRow[];
    changeOrders: ChangeOrderRow[];
    /** Sandbox captures of the stages (DEC-028): source of truth for paid and refunded money. */
    payments: Array<{ amountCents: number; refundedCents: number }>;
  },
  role: 'CLIENT' | 'PROFESSIONAL',
  now = new Date(),
): MultiDayDto {
  const open = OPEN_FOR_STAGES.includes(b.status);
  const total = (s: StageRow) => s.priceCents + s.clientFeeCents;
  const today = workDayOf(now);
  const todaySession = b.sessions.find((s) => s.day.toISOString().slice(0, 10) === today);
  const running = b.stages.some((s) => s.status === 'IN_PROGRESS');
  const isPro = role === 'PROFESSIONAL';
  return {
    workDays: b.workDays,
    daysWorked: b.sessions.length,
    stages: b.stages.map((s) => ({
      id: s.id,
      seq: s.seq,
      title: s.title,
      days: s.days,
      status: s.status,
      serviceCents: s.priceCents,
      totalCents: total(s),
      professionalNetCents: s.priceCents - s.commissionCents,
      fromChangeOrder: s.changeOrderId !== null,
      deliveredAt: s.deliveredAt?.toISOString() ?? null,
      autoReleaseAt:
        s.status === 'AWAITING_CONFIRMATION' && s.deliveredAt
          ? new Date(s.deliveredAt.getTime() + STAGE_AUTO_RELEASE_MS).toISOString()
          : null,
      allowedActions: stageActionsFor(s, b.stages, role, open),
    })),
    sessions: b.sessions.map((s) => ({
      day: s.day.toISOString().slice(0, 10),
      checkInAt: s.checkInAt.toISOString(),
      checkOutAt: s.checkOutAt?.toISOString() ?? null,
    })),
    changeOrders: b.changeOrders.map((c) => ({
      id: c.id,
      status: c.status,
      description: c.description,
      deltaCents: c.deltaCents,
      extraDays: c.extraDays,
      targetStageTitle: c.targetStage?.title ?? null,
      createdAt: c.createdAt.toISOString(),
      answeredAt: c.answeredAt?.toISOString() ?? null,
    })),
    paidCents: b.payments.reduce((a, p) => a + p.amountCents, 0),
    releasedCents: b.stages
      .filter((s) => s.status === 'COMPLETED')
      .reduce((a, s) => a + total(s) - s.refundedCents, 0),
    refundedCents: b.payments.reduce((a, p) => a + p.refundedCents, 0),
    unpaidCents: open
      ? b.stages.filter((s) => s.status === 'PENDING_PAYMENT').reduce((a, s) => a + total(s), 0)
      : 0,
    canCheckIn: isPro && open && running && !todaySession,
    canCheckOut: isPro && open && !!todaySession && !todaySession.checkOutAt,
    canProposeChange:
      isPro &&
      OPEN_FOR_CHANGES.includes(b.status) &&
      !b.changeOrders.some((c) => c.status === 'PROPOSED') &&
      b.stages.some(isLiveStage),
  };
}
