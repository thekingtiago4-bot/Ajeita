import { z } from 'zod';
import { type BookingStatus } from './booking-state.js';

/**
 * Recurring plans (PRODUCT §14, DEC-029/036): a completed booking becomes a weekly, every-other-week or
 * monthly plan at the same weekday and time. The plan creates ordinary bookings 14 days ahead.
 * Local time is São Paulo, fixed UTC−3 (no DST since 2019 — DEC-026).
 */
export const RECURRING_FREQUENCIES = ['WEEKLY', 'BIWEEKLY', 'MONTHLY'] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];
export const RECURRING_PLAN_STATUSES = ['ACTIVE', 'PAUSED', 'CANCELLED'] as const;
export type RecurringPlanStatus = (typeof RECURRING_PLAN_STATUSES)[number];

export const RECURRING_HORIZON_DAYS = 14;
/** The professional may decline a date (or end the plan) only this far ahead. */
export const PRO_DECLINE_NOTICE_DAYS = 7;
/** How many upcoming dates the plan screen lists. */
export const RECURRING_PREVIEW_COUNT = 6;

const DAY_MS = 86_400_000;
const SP_OFFSET_MS = 3 * 60 * 60 * 1000;
const WEEKDAYS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

interface LocalParts {
  y: number;
  m: number;
  day: number;
  weekday: number;
  minutes: number;
}
function local(d: Date): LocalParts {
  const l = new Date(d.getTime() - SP_OFFSET_MS);
  return {
    y: l.getUTCFullYear(),
    m: l.getUTCMonth(),
    day: l.getUTCDate(),
    weekday: l.getUTCDay(),
    minutes: l.getUTCHours() * 60 + l.getUTCMinutes(),
  };
}
function fromLocal(y: number, m: number, day: number, minutes: number): Date {
  return new Date(Date.UTC(y, m, day, 0, minutes) + SP_OFFSET_MS);
}

/** Monthly plans repeat on the same "nth weekday" (1st–4th), so the professional's weekly agenda still fits. */
export function nthWeekdayOf(anchor: Date): number {
  return Math.min(4, Math.ceil(local(anchor).day / 7));
}

function nthWeekdayIn(y: number, m: number, weekday: number, n: number, minutes: number): Date {
  const firstWeekday = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const day = 1 + ((weekday - firstWeekday + 7) % 7) + (n - 1) * 7;
  return fromLocal(y, m, day, minutes);
}

export interface RecurrenceRule {
  frequency: RecurringFrequency;
  /** The source booking's start: weekday and time come from it. It is not a plan date itself. */
  anchor: Date;
}

/** Plan dates in [from, until], strictly after the anchor (the source booking), at most `max`. */
export function occurrencesBetween(
  rule: RecurrenceRule,
  from: Date,
  until: Date,
  max = 60,
): Date[] {
  const out: Date[] = [];
  const start = Math.max(from.getTime(), rule.anchor.getTime() + 1);
  if (rule.frequency === 'MONTHLY') {
    const a = local(rule.anchor);
    const n = nthWeekdayOf(rule.anchor);
    const f = local(new Date(start));
    let y = f.y;
    let m = f.m;
    for (let i = 0; i < 240 && out.length < max; i++) {
      const t = nthWeekdayIn(y, m, a.weekday, n, a.minutes);
      if (t.getTime() > until.getTime()) break;
      if (t.getTime() >= start) out.push(t);
      m += 1;
      if (m === 12) {
        m = 0;
        y += 1;
      }
    }
    return out;
  }
  const step = (rule.frequency === 'WEEKLY' ? 7 : 14) * DAY_MS;
  const k = Math.max(0, Math.ceil((start - rule.anchor.getTime()) / step));
  for (
    let t = rule.anchor.getTime() + k * step;
    t <= until.getTime() && out.length < max;
    t += step
  )
    out.push(new Date(t));
  return out;
}

export function isOccurrence(rule: RecurrenceRule, start: Date): boolean {
  return occurrencesBetween(rule, start, start, 1).some((d) => d.getTime() === start.getTime());
}

function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return min ? `${h}h${String(min).padStart(2, '0')}` : `${h}h`;
}

/** "Toda semana · terça-feira às 9h" — the plan's rule in plain words. */
export function recurrenceLabel(rule: RecurrenceRule): string {
  const a = local(rule.anchor);
  const when = `${WEEKDAYS[a.weekday] ?? ''} às ${clock(a.minutes)}`;
  switch (rule.frequency) {
    case 'WEEKLY':
      return `Toda semana · ${when}`;
    case 'BIWEEKLY':
      return `A cada 15 dias · ${when}`;
    case 'MONTHLY':
      return `Todo mês · ${nthWeekdayOf(rule.anchor)}ª ${when}`;
  }
}

export const FREQUENCY_LABEL: Record<RecurringFrequency, string> = {
  WEEKLY: 'Toda semana',
  BIWEEKLY: 'A cada 15 dias',
  MONTHLY: 'Todo mês',
};

export type RecurringAction = 'PAUSE' | 'RESUME' | 'CANCEL' | 'END';

/** Client pauses/resumes/cancels at any time without a fee; the professional can only end it (with notice). */
export function recurringActionsFor(
  status: RecurringPlanStatus,
  role: 'CLIENT' | 'PROFESSIONAL',
): RecurringAction[] {
  if (status === 'CANCELLED') return [];
  if (role === 'PROFESSIONAL') return ['END'];
  return status === 'ACTIVE' ? ['PAUSE', 'CANCEL'] : ['RESUME', 'CANCEL'];
}

/** A generated date can be skipped by the client while still unpaid; paid ones are cancelled as bookings. */
export function canClientSkip(
  start: Date,
  bookingStatus: BookingStatus | null,
  now = new Date(),
): boolean {
  return start.getTime() > now.getTime() && (!bookingStatus || bookingStatus === 'PENDING_PAYMENT');
}

export function canProDecline(
  start: Date,
  bookingStatus: BookingStatus | null,
  now = new Date(),
): boolean {
  const notice = start.getTime() - now.getTime() >= PRO_DECLINE_NOTICE_DAYS * DAY_MS;
  return (
    notice &&
    (!bookingStatus || bookingStatus === 'PENDING_PAYMENT' || bookingStatus === 'CONFIRMED')
  );
}

export const createRecurringPlanSchema = z.object({
  bookingId: z.uuid(),
  frequency: z.enum(RECURRING_FREQUENCIES),
});
export type CreateRecurringPlanInput = z.input<typeof createRecurringPlanSchema>;

export const occurrenceSchema = z.object({ start: z.iso.datetime({ offset: true }) });
export type OccurrenceInput = z.input<typeof occurrenceSchema>;

export type OccurrenceState = 'PLANNED' | 'SKIPPED' | 'DECLINED' | 'UNAVAILABLE' | 'BOOKED';

export interface RecurringOccurrenceDto {
  start: string;
  state: OccurrenceState;
  bookingId: string | null;
  bookingStatus: BookingStatus | null;
  canSkip: boolean;
  canDecline: boolean;
}

export interface RecurringPlanDto {
  id: string;
  status: RecurringPlanStatus;
  frequency: RecurringFrequency;
  label: string;
  title: string;
  category: { slug: string; name: string; icon: string };
  price: { serviceCents: number; totalCents: number };
  /** Full address for the client; district only for the professional. */
  addressLabel: string | null;
  district: string | null;
  professional: { id: string; displayName: string; avatarUrl: string | null };
  client: { firstName: string };
  viewerRole: 'CLIENT' | 'PROFESSIONAL';
  sourceBookingId: string;
  createdAt: string;
  upcoming: RecurringOccurrenceDto[];
  allowedActions: RecurringAction[];
}
