import { type MessagePageDto } from '@ajeita/shared';
import { staleKeysFor } from '@/features/realtime/events';
import { flattenPages } from '../useMessaging';

describe('realtime hints → stale queries', () => {
  it('a new message refreshes the inbox and that conversation only', () => {
    expect(staleKeysFor('message', { conversationId: 'c1' })).toEqual([
      ['conversations'],
      ['messages', 'c1'],
    ]);
  });
  it('booking changes refresh lists, the booking and the inbox', () => {
    expect(staleKeysFor('booking.updated', { bookingId: 'b1' })).toEqual([
      ['bookings'],
      ['booking', 'b1'],
      ['conversations'],
    ]);
  });
  it('ignores malformed payloads instead of crashing', () => {
    expect(staleKeysFor('request.updated', { requestId: 42 })).toEqual([
      ['requests'],
      ['conversations'],
    ]);
    expect(staleKeysFor('notification', null)).toEqual([['notifications']]);
  });
});

describe('flattenPages', () => {
  const page = (ids: string[], nextCursor: string | null): MessagePageDto => ({
    items: ids.map((id) => ({
      id,
      conversationId: 'c',
      senderRole: 'CLIENT',
      mine: true,
      kind: 'TEXT',
      body: id,
      masked: false,
      createdAt: '',
      readAt: null,
    })),
    nextCursor,
  });
  it('orders older pages before newer ones, oldest message first', () => {
    const data = {
      pages: [page(['m3', 'm4'], 'x'), page(['m1', 'm2'], null)],
      pageParams: [null, 'x'],
    };
    expect(flattenPages(data).map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
  });

  it('urgent hints refresh the call and the offers list', () => {
    expect(staleKeysFor('request.updated', { requestId: 'r1' })).toContainEqual(['urgent', 'r1']);
    expect(staleKeysFor('dispatch.offer', { requestId: 'r1' })).toEqual([['dispatch-offers']]);
    expect(staleKeysFor('booking.location', { bookingId: 'b1' })).toEqual([['tracking', 'b1']]);
    expect(staleKeysFor('recurring.updated', { planId: 'r1' })).toEqual([
      ['recurring-list'],
      ['recurring', 'r1'],
    ]);
  });
});
