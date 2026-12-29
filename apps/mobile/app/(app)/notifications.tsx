import { formatChatTime, type NotificationDto } from '@ajeita/shared';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hrefFor } from '@/features/messaging/notificationLink';
import { useMarkNotificationsRead, useNotifications } from '@/features/messaging/useMessaging';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  type IconProps,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

const ICONS: Record<NotificationDto['type'], IconProps['name']> = {
  REQUEST_NEW_OPPORTUNITY: 'Lightning',
  PROPOSAL_RECEIVED: 'Receipt',
  PROPOSAL_ACCEPTED: 'SealCheck',
  BOOKING_PAID: 'ShieldCheck',
  BOOKING_EN_ROUTE: 'Car',
  BOOKING_IN_PROGRESS: 'Wrench',
  BOOKING_AWAITING_CONFIRMATION: 'Check',
  BOOKING_COMPLETED: 'HandCoins',
  BOOKING_CANCELLED: 'Warning',
  MESSAGE_RECEIVED: 'ChatCircle',
  URGENT_OFFER: 'Lightning',
  URGENT_ASSIGNED: 'Truck',
  URGENT_NO_PROFESSIONAL: 'Warning',
  PRICE_APPROVAL_REQUESTED: 'Receipt',
  PRICE_APPROVAL_ANSWERED: 'Check',
  RECURRING_PLAN_CREATED: 'Repeat',
  RECURRING_OCCURRENCE_CREATED: 'CalendarBlank',
  RECURRING_DATE_UNAVAILABLE: 'CalendarX',
  RECURRING_PLAN_CHANGED: 'Repeat',
  STAGE_PAID: 'ShieldCheck',
  STAGE_DELIVERED: 'SealCheck',
  STAGE_DISPUTED: 'Warning',
  CHANGE_ORDER_PROPOSED: 'Receipt',
  CHANGE_ORDER_ANSWERED: 'Receipt',
};

export default function NotificationsScreen() {
  const t = useTheme();
  const q = useNotifications();
  const markRead = useMarkNotificationsRead();
  const unread = q.data?.unreadCount ?? 0;

  const open = (n: NotificationDto) => {
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.link) router.push(hrefFor(n.link));
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      edges={['top', 'left', 'right']}
    >
      <ScreenHeader
        title="Notificações"
        right={
          unread > 0 ? (
            <Button
              label="Ler todas"
              variant="ghost"
              loading={markRead.isPending}
              onPress={() => markRead.mutate(undefined)}
            />
          ) : undefined
        }
      />
      {q.isPending ? (
        <View style={{ gap: t.space[4], paddingTop: t.space[4] }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={56} radius={t.radius.md} />
          ))}
        </View>
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data.items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingBottom: t.space[8] }}
          ListEmptyComponent={
            <EmptyState
              icon="Bell"
              title="Nada por aqui"
              body="Avisamos aqui quando chegar proposta, mensagem ou mudança nos seus serviços."
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={q.isRefetching}
              onRefresh={() => void q.refetch()}
              tintColor={t.colors.primary}
            />
          }
          renderItem={({ item: n }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${n.readAt ? '' : 'Não lida. '}${n.title}. ${n.body}`}
              onPress={() => open(n)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: t.space[3],
                paddingVertical: t.space[3],
                borderBottomWidth: 1,
                borderBottomColor: t.colors.border,
                backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
              })}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: t.radius.sm,
                  backgroundColor: n.readAt ? t.colors.surfaceMuted : t.colors.primarySubtle,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon
                  name={ICONS[n.type]}
                  size={20}
                  color={n.readAt ? t.colors.textSecondary : t.colors.primary}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                  <Text variant={n.readAt ? 'body' : 'bodyStrong'} style={{ flex: 1 }}>
                    {n.title}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {formatChatTime(n.createdAt)}
                  </Text>
                </View>
                <Text variant="bodySm" tone="secondary">
                  {n.body}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}
