import { formatBRL, formatSaoPaulo } from '@ajeita/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { NotificationBell } from '@/features/messaging/NotificationBell';
import { bookingStatusLabel } from '@/features/orders/labels';
import { OrderCard } from '@/features/orders/OrderCard';
import { useBookings } from '@/features/orders/useOrders';
import { summarizeAvailability } from '@/features/pro/availabilitySummary';
import { useAvailability } from '@/features/pro/usePro';
import { PlansSection } from '@/features/recurring/PlansSection';
import { UrgentPanel } from '@/features/urgent/UrgentPanel';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import { Card, EmptyState, ErrorState, ListItem, Skeleton, Text } from '@/ui';

const ACTIVE = ['PENDING_PAYMENT', 'CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION'];

export default function AgendaTab() {
  const t = useTheme();
  const { me } = useAuth();
  const { data: slots } = useAvailability();
  const bookings = useBookings('pro');
  useRefetchOnFocus(bookings.refetch);
  const upcoming = (bookings.data ?? []).filter((b) => ACTIVE.includes(b.status));
  const done = (bookings.data ?? [])
    .filter((b) => b.status === 'COMPLETED')
    .reverse()
    .slice(0, 10);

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
            refreshing={bookings.isRefetching}
            onRefresh={() => void bookings.refetch()}
            tintColor={t.colors.primary}
          />
        }
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text variant="title1">Olá, {me?.name?.split(' ')[0] ?? 'profissional'}</Text>
          <NotificationBell />
        </View>
        <UrgentPanel />
        <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
          <ListItem
            icon="Clock"
            title="Seus horários"
            subtitle={summarizeAvailability(slots ?? [])}
            onPress={() => router.push('/work/availability')}
          />
        </Card>
        <PlansSection as="pro" />
        <View style={{ gap: t.space[3] }}>
          <Text variant="overline" tone="secondary">
            Próximos serviços
          </Text>
          {bookings.isPending ? (
            <Skeleton height={96} radius={t.radius.lg} />
          ) : bookings.isError ? (
            <ErrorState onRetry={() => void bookings.refetch()} />
          ) : upcoming.length === 0 ? (
            <EmptyState
              icon="CalendarBlank"
              title="Nenhum serviço agendado"
              body="Quando um cliente aceitar sua proposta ou contratar um pacote, o serviço aparece aqui com data, bairro e valor."
            />
          ) : (
            upcoming.map((b) => (
              <OrderCard
                key={b.id}
                icon={b.category.icon}
                title={b.title}
                subtitle={`${b.client.firstName} · ${b.district ?? ''}${b.scheduledStart ? ` · ${formatSaoPaulo(b.scheduledStart)}` : ''}`}
                badge={bookingStatusLabel(b.status, 'PROFESSIONAL')}
                right={formatBRL(b.price.professionalNetCents)}
                onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
              />
            ))
          )}
        </View>
        {done.length > 0 ? (
          <View style={{ gap: t.space[3] }}>
            <Text variant="overline" tone="secondary">
              Concluídos
            </Text>
            {done.map((b) => (
              <OrderCard
                key={b.id}
                icon={b.category.icon}
                title={b.title}
                subtitle={b.client.firstName}
                badge={bookingStatusLabel(b.status, 'PROFESSIONAL')}
                right={formatBRL(b.price.professionalNetCents)}
                onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
