import { type ReactNode } from 'react';
import { formatBRL, formatSaoPaulo } from '@ajeita/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { bookingStatusLabel, requestStatusLabel } from '@/features/orders/labels';
import { useBookings, useMyRequests } from '@/features/orders/useOrders';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import { OrderCard } from '@/features/orders/OrderCard';
import { PlansSection } from '@/features/recurring/PlansSection';
import { EmptyState, ErrorState, Skeleton, Text } from '@/ui';

const ACTIVE = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'DISPUTED',
];

export default function OrdersTab() {
  const t = useTheme();
  const requests = useMyRequests();
  const bookings = useBookings('client');
  useRefetchOnFocus(requests.refetch, bookings.refetch);
  const loading = requests.isPending || bookings.isPending;
  const openRequests = (requests.data ?? []).filter(
    (r) => r.status === 'OPEN' || r.status === 'PROPOSALS_CLOSED',
  );
  const active = (bookings.data ?? []).filter((b) => ACTIVE.includes(b.status));
  const past = (bookings.data ?? []).filter((b) => !ACTIVE.includes(b.status)).reverse();
  const empty = !loading && openRequests.length === 0 && (bookings.data ?? []).length === 0;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          paddingTop: t.space[4],
          paddingBottom: t.space[8],
          gap: t.space[5],
        }}
        refreshControl={
          <RefreshControl
            refreshing={requests.isRefetching || bookings.isRefetching}
            onRefresh={() => {
              void requests.refetch();
              void bookings.refetch();
            }}
            tintColor={t.colors.primary}
          />
        }
      >
        <Text variant="title1">Pedidos</Text>
        {loading ? (
          <View style={{ gap: t.space[3] }}>
            <Skeleton height={88} radius={t.radius.lg} />
            <Skeleton height={88} radius={t.radius.lg} />
          </View>
        ) : requests.isError || bookings.isError ? (
          <ErrorState onRetry={() => void Promise.all([requests.refetch(), bookings.refetch()])} />
        ) : empty ? (
          <EmptyState
            icon="ClipboardText"
            title="Nenhum pedido ainda"
            body="Quando você pedir um orçamento ou contratar alguém, acompanhe tudo por aqui."
            actionLabel="Explorar serviços"
            onAction={() => router.push('/services')}
          />
        ) : (
          <>
            <PlansSection as="client" />
            {active.length > 0 ? (
              <Group title="Agendados">
                {active.map((b) => {
                  const s = bookingStatusLabel(b.status, 'CLIENT');
                  return (
                    <OrderCard
                      key={b.id}
                      icon={b.category.icon}
                      title={b.title}
                      subtitle={`${b.professional.displayName}${b.scheduledStart ? ` · ${formatSaoPaulo(b.scheduledStart)}` : ''}`}
                      badge={s}
                      right={formatBRL(b.price.totalCents)}
                      onPress={() =>
                        router.push({ pathname: '/booking/[id]', params: { id: b.id } })
                      }
                    />
                  );
                })}
              </Group>
            ) : null}
            {openRequests.length > 0 ? (
              <Group title="Pedidos de orçamento">
                {openRequests.map((r) => (
                  <OrderCard
                    key={r.id}
                    icon={r.category.icon}
                    title={r.title}
                    subtitle={`Até ${formatSaoPaulo(r.preferredEnd, false)}`}
                    badge={requestStatusLabel(r.status, r.proposalCount)}
                    onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })}
                  />
                ))}
              </Group>
            ) : null}
            {past.length > 0 ? (
              <Group title="Histórico">
                {past.map((b) => (
                  <OrderCard
                    key={b.id}
                    icon={b.category.icon}
                    title={b.title}
                    subtitle={b.professional.displayName}
                    badge={bookingStatusLabel(b.status, 'CLIENT')}
                    right={formatBRL(b.price.totalCents)}
                    onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
                  />
                ))}
              </Group>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space[3] }}>
      <Text variant="overline" tone="secondary">
        {title}
      </Text>
      {children}
    </View>
  );
}
