import {
  type ConversationDto,
  type MessageDto,
  type MessagePageDto,
  type NotificationListDto,
} from '@ajeita/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';

export const messagingKeys = {
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversations', id] as const,
  messages: (id: string) => ['messages', id] as const,
  notifications: ['notifications'] as const,
};

const live = { staleTime: 0 } as const;

export function useConversations() {
  const api = useApi();
  return useQuery({
    queryKey: messagingKeys.conversations,
    queryFn: () => api.get<ConversationDto[]>('/conversations'),
    ...live,
  });
}

/** Conversations for the current mode: the API lists both sides of a dual-role account. */
export function useConversationsAs(role: 'CLIENT' | 'PROFESSIONAL') {
  const q = useConversations();
  const items = (q.data ?? []).filter((c) => c.viewerRole === role);
  const unread = items.reduce((n, c) => n + c.unreadCount, 0);
  return { ...q, items, unread };
}

export function useConversation(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: messagingKeys.conversation(id),
    queryFn: () => api.get<ConversationDto>(`/conversations/${id}`),
    ...live,
  });
}

/** Messages, oldest first. Older pages load with `fetchNextPage` (cursor = ?before=). */
export function useMessages(id: string) {
  const api = useApi();
  const q = useInfiniteQuery({
    queryKey: messagingKeys.messages(id),
    queryFn: ({ pageParam }) =>
      api.get<MessagePageDto>(
        `/conversations/${id}/messages${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    ...live,
  });
  const messages = flattenPages(q.data);
  return { ...q, messages };
}

export function flattenPages(data: InfiniteData<MessagePageDto> | undefined): MessageDto[] {
  if (!data) return [];
  // pages[0] is the newest page; each page is already oldest-first.
  return [...data.pages].reverse().flatMap((p) => p.items);
}

export function useSendMessage(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<MessageDto>(`/conversations/${id}/messages`, { body }),
    onSuccess: (m) => {
      qc.setQueryData<InfiniteData<MessagePageDto>>(messagingKeys.messages(id), (old) => {
        if (!old) return old;
        const [first, ...rest] = old.pages;
        if (!first || first.items.some((x) => x.id === m.id)) return old;
        return { ...old, pages: [{ ...first, items: [...first.items, m] }, ...rest] };
      });
      void qc.invalidateQueries({ queryKey: messagingKeys.conversations });
    },
  });
}

export function useMarkConversationRead(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>(`/conversations/${id}/read`),
    onSuccess: () => {
      qc.setQueryData<ConversationDto[]>(messagingKeys.conversations, (old) =>
        old?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)),
      );
      void qc.invalidateQueries({ queryKey: messagingKeys.notifications });
    },
  });
}

/** Opens the conversation of a booking (created on demand by the API). */
export function useOpenBookingConversation(bookingId: string) {
  const api = useApi();
  return useMutation({
    mutationFn: () => api.get<{ id: string }>(`/bookings/${bookingId}/conversation`),
  });
}

export function useNotifications() {
  const api = useApi();
  return useQuery({
    queryKey: messagingKeys.notifications,
    queryFn: () => api.get<NotificationListDto>('/notifications'),
    ...live,
  });
}

export function useMarkNotificationsRead() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) => api.post<void>('/notifications/read', ids ? { ids } : {}),
    onSuccess: (_v, ids) => {
      const now = new Date().toISOString();
      qc.setQueryData<NotificationListDto>(messagingKeys.notifications, (old) => {
        if (!old) return old;
        const items = old.items.map((n) =>
          !ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n,
        );
        return { items, unreadCount: items.filter((n) => !n.readAt).length };
      });
    },
  });
}
