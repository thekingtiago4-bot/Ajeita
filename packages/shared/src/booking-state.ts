export const BOOKING_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'COMPLETED',
  'DISPUTED',
  'RESOLVED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type BookingActor = 'CLIENT' | 'PROFESSIONAL' | 'SYSTEM' | 'SUPPORT';

interface Transition {
  to: BookingStatus;
  actors: readonly BookingActor[];
}

/** Valid transitions (ARCHITECTURE.md §4). */
const transitions: Record<BookingStatus, readonly Transition[]> = {
  PENDING_PAYMENT: [
    { to: 'CONFIRMED', actors: ['SYSTEM'] },
    { to: 'EXPIRED', actors: ['SYSTEM'] },
    { to: 'CANCELLED', actors: ['CLIENT', 'SYSTEM'] },
  ],
  CONFIRMED: [
    { to: 'EN_ROUTE', actors: ['PROFESSIONAL'] },
    { to: 'IN_PROGRESS', actors: ['PROFESSIONAL'] },
    { to: 'CANCELLED', actors: ['CLIENT', 'PROFESSIONAL', 'SUPPORT'] },
  ],
  EN_ROUTE: [
    { to: 'IN_PROGRESS', actors: ['PROFESSIONAL'] },
    { to: 'CANCELLED', actors: ['CLIENT', 'PROFESSIONAL', 'SUPPORT'] },
  ],
  IN_PROGRESS: [
    { to: 'AWAITING_CONFIRMATION', actors: ['PROFESSIONAL'] },
    { to: 'DISPUTED', actors: ['CLIENT'] },
  ],
  AWAITING_CONFIRMATION: [
    { to: 'COMPLETED', actors: ['CLIENT', 'SYSTEM'] },
    { to: 'DISPUTED', actors: ['CLIENT'] },
  ],
  DISPUTED: [{ to: 'RESOLVED', actors: ['SUPPORT'] }],
  COMPLETED: [],
  RESOLVED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export function canTransition(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingActor,
): boolean {
  return transitions[from].some((t) => t.to === to && t.actors.includes(actor));
}

export function nextStatuses(from: BookingStatus, actor: BookingActor): BookingStatus[] {
  return transitions[from].filter((t) => t.actors.includes(actor)).map((t) => t.to);
}

export function isTerminal(status: BookingStatus): boolean {
  return transitions[status].length === 0;
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: BookingStatus,
    readonly to: BookingStatus,
    readonly actor: BookingActor,
  ) {
    super(`Invalid booking transition ${from} → ${to} by ${actor}`);
    this.name = 'InvalidTransitionError';
  }
}

export function assertTransition(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingActor,
): void {
  if (!canTransition(from, to, actor)) throw new InvalidTransitionError(from, to, actor);
}
