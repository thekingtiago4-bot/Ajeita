import { type QueryKey } from '@tanstack/react-query';

/** Realtime events are hints only (ids + type); data is always re-read through REST. */
export type RealtimeEventName =
  | 'notification'
  | 'message'
  | 'booking.updated'
  | 'request.updated'
  | 'opportunity.new'
  | 'dispatch.offer'
  | 'booking.location'
  | 'recurring.updated';

export const REALTIME_EVENTS: readonly RealtimeEventName[] = [
  'notification',
  'message',
  'booking.updated',
  'request.updated',
  'opportunity.new',
  'dispatch.offer',
  'booking.location',
  'recurring.updated',
];

/** Which cached queries become stale for each server hint. Pure, so it is unit-tested. */
export function staleKeysFor(event: RealtimeEventName, payload: unknown): QueryKey[] {
  const p = (payload ?? {}) as Record<string, unknown>;
  const id = (k: string) => (typeof p[k] === 'string' ? p[k] : null);
  switch (event) {
    case 'notification':
      return [['notifications']];
    case 'message': {
      const c = id('conversationId');
      return c ? [['conversations'], ['messages', c]] : [['conversations']];
    }
    case 'booking.updated': {
      const b = id('bookingId');
      return [['bookings'], ...(b ? [['booking', b]] : []), ['conversations']];
    }
    case 'request.updated': {
      const r = id('requestId');
      return [
        ['requests'],
        ...(r
          ? [
              ['requests', r],
              ['urgent', r],
            ]
          : []),
        ['conversations'],
      ];
    }
    case 'opportunity.new':
      return [['opportunities']];
    case 'dispatch.offer':
      return [['dispatch-offers']];
    case 'booking.location': {
      const b = id('bookingId');
      return b ? [['tracking', b]] : [];
    }
    case 'recurring.updated': {
      const r = id('planId');
      return [['recurring-list'], ...(r ? [['recurring', r]] : [])];
    }
  }
}
