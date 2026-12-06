import { type QueryKey } from '@tanstack/react-query';

/** Realtime events are hints only (ids + type); data is always re-read through REST. */
export type RealtimeEventName =
  'notification' | 'message' | 'booking.updated' | 'request.updated' | 'opportunity.new';

export const REALTIME_EVENTS: readonly RealtimeEventName[] = [
  'notification',
  'message',
  'booking.updated',
  'request.updated',
  'opportunity.new',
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
      return [['requests'], ...(r ? [['requests', r]] : []), ['conversations']];
    }
    case 'opportunity.new':
      return [['opportunities']];
  }
}
