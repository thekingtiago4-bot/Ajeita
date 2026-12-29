import { z } from 'zod';
import { CARD_TOKEN_REQUIRED, needsCardToken, paymentMethodFields } from './payments.js';
import { type BookingStatus } from './booking-state.js';
import { calculateCancellationFee } from './cancellation.js';

/**
 * Multi-day services (PRODUCT §13, DEC-037): proposal with work days and stages, per-stage payment
 * held until the client confirms the stage (or 48 h pass), daily check-in/out, change orders and
 * proportional cancellation. Pure rules shared by app and API.
 */

export const MAX_STAGES = 8;
export const MAX_WORK_DAYS = 60;
export const MAX_CHANGE_ORDER_DAYS = 30;
/** A delivered stage is released to the professional after this long without a dispute. */
export const STAGE_AUTO_RELEASE_MS = 48 * 3_600_000;
export const MIN_STAGE_CENTS = 1000;

export const STAGE_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'COMPLETED',
  'DISPUTED',
  'REFUNDED',
  'CANCELLED',
] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const CHANGE_ORDER_STATUSES = ['PROPOSED', 'APPROVED', 'REJECTED'] as const;
export type ChangeOrderStatus = (typeof CHANGE_ORDER_STATUSES)[number];

const stageInputSchema = z.object({
  title: z.string().trim().min(2, 'Dê um nome à etapa.').max(60),
  priceCents: z.number().int().min(MIN_STAGE_CENTS, 'Cada etapa vale no mínimo R$ 10.'),
  days: z.number().int().min(1).max(MAX_WORK_DAYS),
});
export type StageInput = z.output<typeof stageInputSchema>;

/** Stages stored as JSON on a proposal; invalid or missing → null. */
export function stagesFromJson(json: unknown): StageInput[] | null {
  const r = z.array(stageInputSchema).safeParse(json);
  return r.success && r.data.length > 0 ? r.data : null;
}

/** Summary line, e.g. "5 dias · 2 etapas". */
export function multiDaySummary(workDays: number, stages: number): string {
  const d = `${workDays} ${workDays === 1 ? 'dia' : 'dias'}`;
  return stages > 1 ? `${d} · ${stages} etapas` : d;
}

/** Optional part of a proposal: more than one day and/or stages. */
export const multiDayProposalSchema = z.object({
  workDays: z.number().int().min(1).max(MAX_WORK_DAYS),
  stages: z.array(stageInputSchema).max(MAX_STAGES).optional(),
});

/**
 * Validates the multi-day part against the proposal total. Returns the stages to create (a single
 * "Serviço completo" stage when there are several days and no stages), or null for a one-day job.
 */
export function planStages(
  priceCents: number,
  input: { workDays: number; stages?: StageInput[] | undefined } | undefined,
): { ok: true; stages: StageInput[] | null } | { ok: false; code: string; message: string } {
  if (!input || (input.workDays === 1 && !input.stages?.length)) return { ok: true, stages: null };
  const stages = input.stages?.length
    ? input.stages
    : [{ title: 'Serviço completo', priceCents, days: input.workDays }];
  if (stages.length === 1 && input.stages?.length)
    return { ok: false, code: 'STAGES_TOO_FEW', message: 'Use pelo menos 2 etapas ou nenhuma.' };
  const sum = stages.reduce((s, x) => s + x.priceCents, 0);
  if (sum !== priceCents)
    return {
      ok: false,
      code: 'STAGES_TOTAL_MISMATCH',
      message: 'A soma das etapas precisa ser igual ao valor total.',
    };
  const days = stages.reduce((s, x) => s + x.days, 0);
  if (days !== input.workDays)
    return {
      ok: false,
      code: 'STAGES_DAYS_MISMATCH',
      message: 'A soma dos dias das etapas precisa ser igual ao prazo.',
    };
  return { ok: true, stages };
}

export type StageAction = 'PAY' | 'START' | 'DELIVER' | 'CONFIRM' | 'DISPUTE';

interface StageLike {
  seq: number;
  status: StageStatus;
}

/**
 * Per-stage actions. Stages run in order: the professional starts the first PAID stage only when
 * every earlier stage is already delivered (awaiting, completed or disputed) and none is running.
 */
export function stageActionsFor(
  stage: StageLike,
  all: readonly StageLike[],
  role: 'CLIENT' | 'PROFESSIONAL',
  bookingOpen: boolean,
): StageAction[] {
  if (!bookingOpen) return [];
  if (role === 'CLIENT') {
    if (stage.status === 'PENDING_PAYMENT') return ['PAY'];
    if (stage.status === 'AWAITING_CONFIRMATION') return ['CONFIRM', 'DISPUTE'];
    return [];
  }
  if (stage.status === 'IN_PROGRESS') return ['DELIVER'];
  if (stage.status !== 'PAID') return [];
  const earlier = all.filter((s) => s.seq < stage.seq);
  const blocked =
    all.some((s) => s.status === 'IN_PROGRESS') ||
    earlier.some((s) => s.status === 'PENDING_PAYMENT' || s.status === 'PAID');
  return blocked ? [] : ['START'];
}

/** Stages that still count toward the job (not refunded/cancelled). */
export const isLiveStage = (s: { status: StageStatus }) =>
  s.status !== 'REFUNDED' && s.status !== 'CANCELLED';

/**
 * A multi-day job can be cancelled before it starts or in the middle of the work (proportionally,
 * by either side). The one-visit state machine forbids IN_PROGRESS → CANCELLED, so this is a
 * separate, explicit rule. Once every stage is delivered there is nothing left to cancel.
 */
export function canCancelStaged(status: BookingStatus): boolean {
  return status === 'PENDING_PAYMENT' || status === 'CONFIRMED' || status === 'IN_PROGRESS';
}

export interface CancelStage {
  id: string;
  status: StageStatus;
  /** Service price of the stage (what the professional earns before commission). */
  priceCents: number;
  /** Price + client fee: what the client paid (or would pay) for the stage. */
  totalCents: number;
  startedAt: Date | null;
}

export interface StageCancellation {
  id: string;
  /** New status: delivered work is paid, paid-but-not-started is refunded, unpaid is dropped. */
  to: StageStatus;
  refundCents: number;
  feeCents: number;
}

/**
 * Proportional cancellation (PRODUCT §13). Completed or delivered stages are paid to the
 * professional; paid stages not started are refunded in full; the fee applies only to the stage in
 * progress (or, before anything started, to the first paid stage, by the usual late rule).
 * Disputed stages are left to the dispute. A professional cancelling never charges the client.
 */
export function cancelStages(input: {
  stages: readonly CancelStage[];
  actor: 'CLIENT' | 'PROFESSIONAL';
  now: Date;
  scheduledStart: Date;
}): { stages: StageCancellation[]; refundCents: number; feeCents: number } {
  const started = input.stages.some(
    (s) =>
      s.status === 'IN_PROGRESS' ||
      s.status === 'AWAITING_CONFIRMATION' ||
      s.status === 'COMPLETED',
  );
  const firstPaid = started ? undefined : input.stages.find((s) => s.status === 'PAID');
  const out = input.stages.map((s): StageCancellation => {
    switch (s.status) {
      case 'COMPLETED':
      case 'AWAITING_CONFIRMATION':
        return { id: s.id, to: 'COMPLETED', refundCents: 0, feeCents: 0 };
      case 'DISPUTED':
      case 'REFUNDED':
      case 'CANCELLED':
        return { id: s.id, to: s.status, refundCents: 0, feeCents: 0 };
      case 'PENDING_PAYMENT':
        return { id: s.id, to: 'CANCELLED', refundCents: 0, feeCents: 0 };
      case 'PAID':
      case 'IN_PROGRESS': {
        const charged = s.status === 'IN_PROGRESS' || s.id === firstPaid?.id;
        const feeCents = charged
          ? calculateCancellationFee({
              actor: input.actor,
              mode: 'SCHEDULED',
              enRoute: false,
              priceCents: s.priceCents,
              now: input.now,
              scheduledStart:
                s.status === 'IN_PROGRESS' ? (s.startedAt ?? input.now) : input.scheduledStart,
            }).feeCents
          : 0;
        return { id: s.id, to: 'REFUNDED', refundCents: s.totalCents - feeCents, feeCents };
      }
    }
  });
  return {
    stages: out,
    refundCents: out.reduce((a, s) => a + s.refundCents, 0),
    feeCents: out.reduce((a, s) => a + s.feeCents, 0),
  };
}

/** Change order ("aditivo"): more scope (new stage) or less (cheaper stage not started yet). */
export const createChangeOrderSchema = z
  .object({
    description: z.string().trim().min(5, 'Explique a mudança.').max(400),
    deltaCents: z
      .number()
      .int()
      .refine((v) => v !== 0, 'Informe quanto muda o valor.')
      .refine((v) => Math.abs(v) <= 10_000_000, 'Valor muito alto.'),
    extraDays: z.number().int().min(0).max(MAX_CHANGE_ORDER_DAYS).default(0),
    targetStageId: z.uuid().optional(),
  })
  .refine((v) => v.deltaCents > 0 || v.targetStageId, {
    message: 'Escolha a etapa que fica mais barata.',
    path: ['targetStageId'],
  });
export type CreateChangeOrderInput = z.input<typeof createChangeOrderSchema>;

export const answerChangeOrderSchema = z.object({ approve: z.boolean() });
export const disputeStageSchema = z.object({
  reason: z.string().trim().min(10, 'Conte o que aconteceu (mínimo 10 letras).').max(600),
});
export const payStagesSchema = z
  .object({
    ...paymentMethodFields,
    /** Omit to pay every unpaid stage at once. */
    stageId: z.uuid().optional(),
  })
  .refine(needsCardToken, CARD_TOKEN_REQUIRED);

/** A cheaper stage must not have started and must stay at or above the minimum. */
export function canReduceStage(
  stage: { status: StageStatus; priceCents: number },
  deltaCents: number,
) {
  return (
    (stage.status === 'PENDING_PAYMENT' || stage.status === 'PAID') &&
    stage.priceCents + deltaCents >= MIN_STAGE_CENTS
  );
}

/** "YYYY-MM-DD" of the work day in São Paulo (fixed UTC−3, DEC-026). */
export function workDayOf(at: Date): string {
  return new Date(at.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

export const STAGE_STATUS_LABEL: Record<StageStatus, string> = {
  PENDING_PAYMENT: 'Aguardando pagamento',
  PAID: 'Paga · valor retido',
  IN_PROGRESS: 'Em andamento',
  AWAITING_CONFIRMATION: 'Entregue · confirme',
  COMPLETED: 'Concluída',
  DISPUTED: 'Em contestação',
  REFUNDED: 'Reembolsada',
  CANCELLED: 'Cancelada',
};

// ───── DTOs ─────

export interface StageDto {
  id: string;
  seq: number;
  title: string;
  days: number;
  status: StageStatus;
  serviceCents: number;
  totalCents: number;
  professionalNetCents: number;
  fromChangeOrder: boolean;
  deliveredAt: string | null;
  /** When an undisputed delivered stage is released automatically. */
  autoReleaseAt: string | null;
  allowedActions: StageAction[];
}

export interface ChangeOrderDto {
  id: string;
  status: ChangeOrderStatus;
  description: string;
  deltaCents: number;
  extraDays: number;
  targetStageTitle: string | null;
  createdAt: string;
  answeredAt: string | null;
}

export interface WorkSessionDto {
  day: string;
  checkInAt: string;
  checkOutAt: string | null;
}

export interface MultiDayDto {
  workDays: number;
  daysWorked: number;
  stages: StageDto[];
  sessions: WorkSessionDto[];
  changeOrders: ChangeOrderDto[];
  /** Money: paid by the client, released to the professional, refunded. */
  paidCents: number;
  releasedCents: number;
  refundedCents: number;
  unpaidCents: number;
  canCheckIn: boolean;
  canCheckOut: boolean;
  canProposeChange: boolean;
}

/** Shown on the proposal card. */
export interface ProposalStagesDto {
  workDays: number;
  stages: Array<{ title: string; priceCents: number; days: number }>;
}
