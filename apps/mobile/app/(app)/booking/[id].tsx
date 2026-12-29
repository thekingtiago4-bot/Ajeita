import {
  type BookingDto,
  calculateCancellationFee,
  cancelStages,
  formatBRL,
  formatSaoPaulo,
} from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOpenBookingConversation } from '@/features/messaging/useMessaging';
import { bookingStatusLabel, TIMELINE } from '@/features/orders/labels';
import { useBooking, useBookingCommand } from '@/features/orders/useOrders';
import { MultiDaySection } from '@/features/multiday/MultiDaySection';
import { PaymentPicker } from '@/features/payments/PaymentPicker';
import { PixPending } from '@/features/payments/PixPending';
import { Receipts } from '@/features/payments/Receipts';
import { usePaymentInput } from '@/features/payments/usePaymentInput';
import { MakeRecurringCard, PlanLink } from '@/features/recurring/MakeRecurringCard';
import { UrgentBookingSection } from '@/features/urgent/UrgentBookingSection';
import { ApiError } from '@/lib/api-client';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Banner,
  BottomBar,
  Button,
  Card,
  ErrorState,
  Icon,
  ListItem,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

export default function BookingScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: b, isPending, isError, refetch, isRefetching } = useBooking(id ?? '');
  useRefetchOnFocus(refetch);
  const cmd = useBookingCommand(id ?? '');
  const openChat = useOpenBookingConversation(id ?? '');
  const payInput = usePaymentInput({ onChange: () => cmd.reset() });
  const [changeMethod, setChangeMethod] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (isPending) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          padding: t.size.screenGutter,
          gap: t.space[4],
        }}
      >
        <Skeleton height={28} width="60%" />
        <Skeleton height={200} radius={t.radius.lg} />
        <Skeleton height={120} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !b) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <ErrorState onRetry={() => void refetch()} />
      </SafeAreaView>
    );
  }

  const isClient = b.viewerRole === 'CLIENT';
  const status = bookingStatusLabel(b.status, b.viewerRole);
  const can = (a: BookingDto['allowedActions'][number]) => b.allowedActions.includes(a);
  const error =
    cmd.error instanceof ApiError
      ? cmd.error.message
      : cmd.error
        ? 'Não foi possível concluir a ação.'
        : null;
  // Multi-day job: proportional preview with the same rule as the API (PRODUCT §13).
  const stagedPreview = b.multiDay
    ? cancelStages({
        stages: b.multiDay.stages.map((s) => ({
          id: s.id,
          status: s.status,
          priceCents: s.serviceCents,
          totalCents: s.totalCents,
          startedAt: s.status === 'IN_PROGRESS' ? new Date(0) : null,
        })),
        actor: b.viewerRole,
        now: new Date(),
        scheduledStart: b.scheduledStart ? new Date(b.scheduledStart) : new Date(),
      })
    : null;
  const cancelPreview = stagedPreview
    ? stagedPreview.feeCents
    : b.status === 'PENDING_PAYMENT'
      ? 0
      : calculateCancellationFee({
          actor: b.viewerRole,
          mode: b.mode,
          priceCents: b.price.serviceCents,
          now: new Date(),
          scheduledStart: b.scheduledStart ? new Date(b.scheduledStart) : undefined,
          acceptedAt: b.events.find((e) => e.toStatus === 'CONFIRMED')
            ? new Date(b.events.find((e) => e.toStatus === 'CONFIRMED')?.at ?? 0)
            : undefined,
          enRoute: b.status === 'EN_ROUTE',
        }).feeCents;

  const pixOpen = isClient && !b.multiDay && !!b.pendingPayment;
  const primary = (() => {
    if (can('PAY') && (!pixOpen || changeMethod))
      return {
        label:
          payInput.method === 'PIX'
            ? `Gerar Pix de ${formatBRL(b.price.totalCents)}`
            : `Pagar ${formatBRL(b.price.totalCents)}`,
        disabled: !payInput.ready,
        run: () => {
          const input = payInput.build();
          if (!input) return;
          cmd.mutate({ kind: 'pay', ...input }, { onSuccess: () => setChangeMethod(false) });
        },
      };
    if (can('EN_ROUTE'))
      return {
        label: 'Estou a caminho',
        run: () => cmd.mutate({ kind: 'status', to: 'EN_ROUTE' }),
      };
    if (can('IN_PROGRESS'))
      return {
        label: 'Iniciar serviço',
        run: () => cmd.mutate({ kind: 'status', to: 'IN_PROGRESS' }),
      };
    if (can('AWAITING_CONFIRMATION'))
      return {
        label: 'Concluir serviço',
        run: () => cmd.mutate({ kind: 'status', to: 'AWAITING_CONFIRMATION' }),
      };
    if (can('CONFIRM'))
      return { label: 'Confirmar que foi feito', run: () => cmd.mutate({ kind: 'confirm' }) };
    return null;
  })();
  const reachedIndex = TIMELINE.findIndex((s) => s.status === b.status);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[5],
          paddingBottom: t.space[8],
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={t.colors.primary}
          />
        }
      >
        <ScreenHeader
          onBack={() =>
            router.canGoBack() ? router.back() : router.replace(isClient ? '/orders' : '/agenda')
          }
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isClient ? 'Conversar com o profissional' : 'Conversar com o cliente'
              }
              hitSlop={8}
              disabled={openChat.isPending}
              onPress={() =>
                openChat.mutate(undefined, {
                  onSuccess: (c) =>
                    router.push({ pathname: '/conversation/[id]', params: { id: c.id } }),
                })
              }
              style={({ pressed }) => ({
                width: 48,
                height: 48,
                borderRadius: 24,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
              })}
            >
              <Icon name="ChatCircle" color={t.colors.primary} />
            </Pressable>
          }
        />
        <View style={{ gap: t.space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Icon name={b.category.icon} size={20} color={t.colors.primary} />
            <Text variant="bodySmStrong" tone="brand">
              {b.category.name}
            </Text>
          </View>
          <Text variant="title1">{b.title}</Text>
          {b.scheduledStart ? (
            <Text tone="secondary">{formatSaoPaulo(b.scheduledStart)}</Text>
          ) : null}
          <Badge label={status.label} tone={status.tone} />
        </View>

        <PlanLink b={b} />
        <UrgentBookingSection b={b} />
        <MakeRecurringCard b={b} />
        <MultiDaySection b={b} />

        {!b.multiDay && b.status !== 'CANCELLED' && b.status !== 'EXPIRED' && reachedIndex >= 0 ? (
          <Card>
            <View style={{ gap: t.space[3] }}>
              {TIMELINE.map((s, i) => {
                const done = i <= reachedIndex;
                const at = b.events.find((e) => e.toStatus === s.status)?.at;
                return (
                  <View
                    key={s.status}
                    style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'center' }}
                  >
                    <View
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: done ? t.colors.primary : t.colors.surfaceMuted,
                        borderWidth: i === reachedIndex + 1 ? 2 : 0,
                        borderColor: t.colors.primary,
                      }}
                    >
                      {done ? (
                        <Icon name="Check" size={14} weight="bold" color={t.colors.onPrimary} />
                      ) : null}
                    </View>
                    <Text
                      variant={done ? 'bodySmStrong' : 'bodySm'}
                      tone={done ? 'primary' : 'secondary'}
                      style={{ flex: 1 }}
                    >
                      {s.label}
                    </Text>
                    {at ? (
                      <Text variant="caption" tone="secondary">
                        {new Date(at).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'America/Sao_Paulo',
                        })}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null}

        <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
          {isClient ? (
            <ListItem
              leading={
                <Avatar
                  name={b.professional.displayName}
                  uri={b.professional.avatarUrl}
                  verified={b.professional.verified}
                  size="sm"
                />
              }
              title={b.professional.displayName}
              subtitle={b.professional.verified ? 'Identidade verificada' : 'Profissional'}
              onPress={() =>
                router.push({ pathname: '/pro/[id]', params: { id: b.professional.id } })
              }
            />
          ) : (
            <ListItem
              icon="User"
              title={`Cliente: ${b.client.firstName}`}
              subtitle="Contato pelo chat do app"
            />
          )}
          {b.urgent ? (
            <>
              <ListItem
                icon="MapPin"
                title={b.urgent.pickupLabel ?? 'Local do atendimento'}
                subtitle={
                  b.urgent.pickup
                    ? 'Local de atendimento'
                    : 'Local liberado assim que o chamado for aceito'
                }
              />
              {b.urgent.destinationLabel ? (
                <ListItem icon="Truck" title={b.urgent.destinationLabel} subtitle="Destino" />
              ) : null}
            </>
          ) : (
            <ListItem
              icon="MapPin"
              title={
                b.address ? `${b.address.street}, ${b.address.number}` : (b.district ?? 'Endereço')
              }
              subtitle={
                b.address
                  ? `${b.address.complement ? `${b.address.complement} · ` : ''}${b.address.district}, ${b.address.city}/${b.address.state}`
                  : 'Endereço completo liberado após o pagamento'
              }
            />
          )}
        </Card>

        <Card>
          <View style={{ gap: t.space[2] }}>
            {isClient ? (
              <>
                <Row label="Serviço" value={formatBRL(b.price.serviceCents)} />
                <Row
                  label="Taxa de serviço"
                  value={formatBRL(b.price.clientFeeCents)}
                  hint="Pagamento protegido e garantia"
                />
                <View
                  style={{
                    height: 1,
                    backgroundColor: t.colors.border,
                    marginVertical: t.space[1],
                  }}
                />
                <Row label="Total" value={formatBRL(b.price.totalCents)} strong />
              </>
            ) : (
              <>
                <Row label="Valor do serviço" value={formatBRL(b.price.serviceCents)} />
                <Row label="Comissão Ajeita" value={`− ${formatBRL(b.price.commissionCents)}`} />
                <View
                  style={{
                    height: 1,
                    backgroundColor: t.colors.border,
                    marginVertical: t.space[1],
                  }}
                />
                <Row label="Você recebe" value={formatBRL(b.price.professionalNetCents)} strong />
              </>
            )}
            {b.status === 'CANCELLED' && b.cancellationFeeCents ? (
              <Row label="Taxa de cancelamento" value={formatBRL(b.cancellationFeeCents)} />
            ) : null}
          </View>
        </Card>

        {can('PAY') && pixOpen && !changeMethod && b.pendingPayment ? (
          <PixPending
            payment={b.pendingPayment}
            bookingId={b.id}
            onChangeMethod={() => setChangeMethod(true)}
          />
        ) : can('PAY') ? (
          <PaymentPicker state={payInput} />
        ) : null}

        {isClient && !b.multiDay ? (
          <Receipts payments={b.payments} released={b.status === 'COMPLETED'} />
        ) : null}

        {b.status === 'AWAITING_CONFIRMATION' && isClient ? (
          <Banner
            message={`Confirme se o serviço foi feito como combinado. O pagamento continua retido até você confirmar${
              b.autoReleaseAt ? ` ou, sem resposta, até ${formatSaoPaulo(b.autoReleaseAt)}` : ''
            }.`}
          />
        ) : null}
        {b.status === 'AWAITING_CONFIRMATION' && !isClient && b.autoReleaseAt ? (
          <Banner
            message={`Aguardando o cliente confirmar. Sem resposta, o valor é liberado para você em ${formatSaoPaulo(b.autoReleaseAt)}.`}
          />
        ) : null}
        {error ? <Banner tone="danger" icon="Warning" message={error} /> : null}

        {can('CANCEL') ? (
          confirmCancel ? (
            <Card variant="flat">
              <View style={{ gap: t.space[3] }}>
                <Text variant="bodyStrong">
                  {b.multiDay ? 'Encerrar o serviço agora?' : 'Cancelar este agendamento?'}
                </Text>
                <Text variant="bodySm" tone="secondary">
                  {stagedPreview
                    ? `Etapas concluídas ou entregues ficam pagas ao profissional. ${
                        isClient
                          ? `Você recebe ${formatBRL(stagedPreview.refundCents)} de volta`
                          : `O cliente recebe ${formatBRL(stagedPreview.refundCents)} de volta`
                      }${stagedPreview.feeCents > 0 ? `; taxa de ${formatBRL(stagedPreview.feeCents)} sobre a etapa em andamento` : ''}.`
                    : cancelPreview > 0
                      ? `Pela política de cancelamento, será cobrada uma taxa de ${formatBRL(cancelPreview)}, repassada ao profissional.`
                      : isClient
                        ? 'Sem custo: você recebe o valor integral de volta.'
                        : 'O cliente recebe o valor integral de volta. Cancelamentos frequentes afetam sua posição nas buscas.'}
                </Text>
                <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Manter"
                      variant="secondary"
                      fullWidth
                      onPress={() => setConfirmCancel(false)}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Cancelar"
                      variant="danger"
                      fullWidth
                      loading={cmd.isPending}
                      onPress={() =>
                        cmd.mutate({ kind: 'cancel' }, { onSettled: () => setConfirmCancel(false) })
                      }
                    />
                  </View>
                </View>
              </View>
            </Card>
          ) : (
            <Button
              label={b.multiDay ? 'Encerrar o serviço' : 'Cancelar agendamento'}
              variant="ghost"
              fullWidth
              onPress={() => setConfirmCancel(true)}
            />
          )
        ) : null}
      </ScrollView>
      {primary ? (
        <BottomBar>
          <Button
            label={primary.label}
            size="lg"
            fullWidth
            loading={cmd.isPending && !confirmCancel}
            disabled={'disabled' in primary ? primary.disabled : false}
            onPress={primary.run}
          />
        </BottomBar>
      ) : null}
    </SafeAreaView>
  );
}

function Row({
  label,
  value,
  hint,
  strong,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text variant={strong ? 'bodyStrong' : 'body'}>{label}</Text>
        {hint ? (
          <Text variant="caption" tone="secondary">
            {hint}
          </Text>
        ) : null}
      </View>
      <Text variant={strong ? 'title3' : 'body'} tabular>
        {value}
      </Text>
    </View>
  );
}
