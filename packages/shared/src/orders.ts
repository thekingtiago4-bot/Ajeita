import { z } from 'zod';
import { paymentMethodSchema, type PaymentDto } from './payments.js';
import { multiDayProposalSchema, type MultiDayDto, type ProposalStagesDto } from './multiday.js';
import { type BookingStatus } from './booking-state.js';
import { type PriceBreakdown } from './pricing.js';

/**
 * Requests, proposals and bookings (PRODUCT §4.2–4.3).
 * Times are UTC ISO strings on the wire; local time is America/Sao_Paulo (UTC−3, no DST since 2019 — DEC-026).
 */
export const SAO_PAULO_OFFSET_MIN = -180;

export const MIN_LEAD_TIME_MS = 2 * 60 * 60 * 1000;
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
export const REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PROPOSALS_PER_REQUEST = 5;

const isoDateTime = z.iso.datetime({ offset: true });

export const createServiceRequestSchema = z
  .object({
    categorySlug: z.string().min(2).max(60),
    title: z.string().trim().min(3, 'Dê um título curto ao pedido.').max(80),
    description: z
      .string()
      .trim()
      .min(10, 'Descreva o serviço com um pouco mais de detalhe.')
      .max(1500),
    addressId: z.uuid(),
    preferredStart: isoDateTime,
    preferredEnd: isoDateTime,
    budgetHintCents: z.number().int().min(0).max(10_000_000).optional(),
  })
  .refine((r) => Date.parse(r.preferredEnd) > Date.parse(r.preferredStart), {
    message: 'A janela de datas é inválida.',
    path: ['preferredEnd'],
  });
export type CreateServiceRequestInput = z.input<typeof createServiceRequestSchema>;

export const createProposalSchema = z.object({
  priceCents: z.number().int().min(1000, 'Valor mínimo de R$ 10.').max(10_000_000),
  proposedStart: isoDateTime,
  message: z.string().trim().max(600).optional(),
  /** Several days and/or stages (PRODUCT §13, DEC-037). Omit for a one-day job. */
  multiDay: multiDayProposalSchema.optional(),
});
export type CreateProposalInput = z.input<typeof createProposalSchema>;

export const createPackageBookingSchema = z.object({
  packageId: z.uuid(),
  addressId: z.uuid(),
  scheduledStart: isoDateTime,
});
export type CreatePackageBookingInput = z.input<typeof createPackageBookingSchema>;

/** Pix → an open QR code (confirmed by webhook); card → charged now with the app's token. */
export const payBookingSchema = paymentMethodSchema;

export const PRO_STATUS_ACTIONS = ['EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION'] as const;
export const bookingStatusSchema = z.object({ to: z.enum(PRO_STATUS_ACTIONS) });

export const cancelBookingSchema = z.object({ reason: z.string().trim().max(300).optional() });

export type RequestStatus = 'OPEN' | 'PROPOSALS_CLOSED' | 'BOOKED' | 'EXPIRED' | 'CANCELLED';
export type ProposalStatus = 'SENT' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'EXPIRED';

export interface ProposalDto {
  id: string;
  status: ProposalStatus;
  priceCents: number;
  proposedStart: string;
  message: string | null;
  expiresAt: string;
  createdAt: string;
  /** Work days and stages; null for a one-day job. */
  multiDay: ProposalStagesDto | null;
  /** Chat with this professional about the request. */
  conversationId: string | null;
  professional: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    verified: boolean;
    ratingSum: number;
    ratingCount: number;
    completedJobs: number;
  };
}

export interface ServiceRequestDto {
  id: string;
  status: RequestStatus;
  category: { slug: string; name: string; icon: string };
  title: string;
  description: string;
  preferredStart: string;
  preferredEnd: string;
  address: { street: string; number: string; district: string; city: string } | null;
  proposalCount: number;
  maxProposals: number;
  expiresAt: string;
  createdAt: string;
  bookingId: string | null;
  proposals: ProposalDto[];
}

/** What a professional sees before proposing: no exact address, coarse distance. */
export interface OpportunityDto {
  id: string;
  category: { slug: string; name: string; icon: string };
  title: string;
  description: string;
  district: string | null;
  city: string | null;
  distanceKm: number;
  preferredStart: string;
  preferredEnd: string;
  budgetHintCents: number | null;
  proposalCount: number;
  maxProposals: number;
  clientFirstName: string;
  createdAt: string;
  myProposal: Pick<
    ProposalDto,
    'id' | 'status' | 'priceCents' | 'proposedStart' | 'conversationId'
  > | null;
  /** Commission for this category, so the app can show the net amount before proposing. */
  commissionBps: number;
}

export interface BookingDto {
  id: string;
  status: BookingStatus;
  mode: 'SCHEDULED' | 'URGENT';
  category: { slug: string; name: string; icon: string };
  title: string;
  scheduledStart: string | null;
  price: PriceBreakdown;
  /** Revealed to the professional only once the booking is paid (anti-disintermediation). */
  address: {
    street: string;
    number: string;
    complement: string | null;
    district: string;
    city: string;
    state: string;
  } | null;
  district: string | null;
  /** Urgent calls: where to go (exact point only once paid, like the address). */
  urgent: {
    pickupLabel: string | null;
    destinationLabel: string | null;
    pickup: { lat: number; lng: number } | null;
    destination: { lat: number; lng: number } | null;
    /** Maximum agreed when calling (top of the range). */
    capCents: number | null;
    /** Final price set by the professional (null until then). */
    finalPriceSet: boolean;
    /** Price above the cap waiting for the client's answer. */
    priceChange: { proposedCents: number; reason: string | null } | null;
  } | null;
  client: { firstName: string };
  professional: { id: string; displayName: string; avatarUrl: string | null; verified: boolean };
  /** Occurrence of a recurring plan (DEC-036), or null. */
  recurring: { planId: string; label: string } | null;
  /** Client may turn this completed booking into a recurring plan. */
  canMakeRecurring: boolean;
  /** Multi-day job with stages (DEC-037); null for a regular booking. */
  multiDay: MultiDayDto | null;
  /** Open Pix charge waiting to be paid (booking or stages), or null. */
  pendingPayment: PaymentDto | null;
  /** Client: payments made for this booking (receipts). */
  payments: PaymentDto[];
  /** One-visit booking delivered: released to the professional at this time if nobody answers. */
  autoReleaseAt: string | null;
  viewerRole: 'CLIENT' | 'PROFESSIONAL';
  allowedActions: BookingAction[];
  cancellationFeeCents: number | null;
  cancelledBy: 'CLIENT' | 'PROFESSIONAL' | 'SYSTEM' | 'SUPPORT' | null;
  events: Array<{ toStatus: BookingStatus; at: string }>;
  createdAt: string;
}

export type BookingAction =
  | 'PAY'
  | 'EN_ROUTE'
  | 'IN_PROGRESS'
  | 'AWAITING_CONFIRMATION'
  | 'CONFIRM'
  | 'CANCEL'
  | 'SET_FINAL_PRICE'
  | 'ANSWER_PRICE';

/** UI actions available to each side for a status (mirrors booking-state transitions). */
export function bookingActionsFor(
  status: BookingStatus,
  role: 'CLIENT' | 'PROFESSIONAL',
): BookingAction[] {
  if (role === 'CLIENT') {
    if (status === 'PENDING_PAYMENT') return ['PAY', 'CANCEL'];
    if (status === 'CONFIRMED' || status === 'EN_ROUTE') return ['CANCEL'];
    if (status === 'AWAITING_CONFIRMATION') return ['CONFIRM'];
    return [];
  }
  if (status === 'CONFIRMED') return ['EN_ROUTE', 'IN_PROGRESS', 'CANCEL'];
  if (status === 'EN_ROUTE') return ['IN_PROGRESS', 'CANCEL'];
  if (status === 'IN_PROGRESS') return ['AWAITING_CONFIRMATION'];
  return [];
}

/** Local wall-clock parts in São Paulo for a UTC instant. */
export function saoPauloParts(at: Date): { weekday: number; minuteOfDay: number; date: string } {
  const local = new Date(at.getTime() + SAO_PAULO_OFFSET_MIN * 60_000);
  return {
    weekday: local.getUTCDay(),
    minuteOfDay: local.getUTCHours() * 60 + local.getUTCMinutes(),
    date: local.toISOString().slice(0, 10),
  };
}

/** UTC instant for a São Paulo local date ("2026-12-07") and minute of day. */
export function saoPauloToUtc(date: string, minuteOfDay: number): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 0, minuteOfDay) - SAO_PAULO_OFFSET_MIN * 60_000);
}

/** True when [start, start+duration) fits entirely inside one availability slot of that local day. */
export function fitsAvailability(
  slots: Array<{ weekday: number; startMinute: number; endMinute: number }>,
  start: Date,
  durationMin: number,
): boolean {
  const { weekday, minuteOfDay } = saoPauloParts(start);
  const end = minuteOfDay + durationMin;
  return slots.some(
    (s) => s.weekday === weekday && minuteOfDay >= s.startMinute && end <= s.endMinute,
  );
}

/** Bookable start times (UTC) for a local day, on a grid, respecting lead time and duration. */
export function bookableStarts(
  slots: Array<{ weekday: number; startMinute: number; endMinute: number }>,
  date: string,
  durationMin: number,
  now: Date,
  stepMin = 60,
): Date[] {
  const out: Date[] = [];
  for (let minute = 0; minute + durationMin <= 1440; minute += stepMin) {
    const start = saoPauloToUtc(date, minute);
    if (start.getTime() - now.getTime() < MIN_LEAD_TIME_MS) continue;
    if (fitsAvailability(slots, start, durationMin)) out.push(start);
  }
  return out;
}

/** "sáb., 7 dez · 14:00" in São Paulo time. */
export function formatSaoPaulo(iso: string, withTime = true): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Sao_Paulo',
  });
  if (!withTime) return date;
  const time = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
  return `${date} · ${time}`;
}
