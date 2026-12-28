import { formatBRL, formatSaoPaulo, type RecurringOccurrenceDto } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { occurrenceLabel, planStatusLabel } from '@/features/recurring/labels';
import { usePlanCommand, useRecurringPlan } from '@/features/recurring/useRecurring';
import { ApiError } from '@/lib/api-client';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  Icon,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

/** Recurring plan (PRODUCT §14, DEC-036): next dates, skip/decline a date, pause, resume or end. */
export default function RecurringPlanScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: p, isPending, isError, refetch, isRefetching } = useRecurringPlan(id ?? '');
  useRefetchOnFocus(refetch);
  const cmd = usePlanCommand(id ?? '');
  const [confirmEnd, setConfirmEnd] = useState(false);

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
        <Skeleton height={120} radius={t.radius.lg} />
        <Skeleton height={240} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !p) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <ErrorState onRetry={() => void refetch()} />
      </SafeAreaView>
    );
  }

  const isClient = p.viewerRole === 'CLIENT';
  const status = planStatusLabel(p.status);
  const can = (a: (typeof p.allowedActions)[number]) => p.allowedActions.includes(a);
  const error =
    cmd.error instanceof ApiError
      ? cmd.error.message
      : cmd.error
        ? 'Não foi possível concluir a ação.'
        : null;
  const firstName = p.professional.displayName.split(' ')[0] ?? 'O profissional';

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          paddingBottom: t.space[8],
          gap: t.space[5],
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
        />
        <View style={{ gap: t.space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Icon name="Repeat" size={20} color={t.colors.primary} />
            <Text variant="bodySmStrong" tone="brand">
              Plano · {p.category.name}
            </Text>
          </View>
          <Text variant="title1">{p.title}</Text>
          <Text tone="secondary">{p.label}</Text>
          <Badge label={status.label} tone={status.tone} />
        </View>

        <Card>
          <View style={{ gap: t.space[4] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
              {isClient ? (
                <Avatar name={p.professional.displayName} uri={p.professional.avatarUrl} />
              ) : (
                <Avatar name={p.client.firstName} />
              )}
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">
                  {isClient ? p.professional.displayName : `Cliente: ${p.client.firstName}`}
                </Text>
                <Text variant="bodySm" tone="secondary">
                  {isClient ? (p.addressLabel ?? p.district ?? '') : (p.district ?? '')}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text tone="secondary">Por visita</Text>
              <Text variant="bodyStrong">
                {formatBRL(isClient ? p.price.totalCents : p.price.serviceCents)}
              </Text>
            </View>
          </View>
        </Card>

        <View style={{ gap: t.space[3] }}>
          <Text variant="title3">
            {p.status === 'ACTIVE' ? 'Próximas datas' : 'Datas já agendadas'}
          </Text>
          {p.upcoming.length === 0 ? (
            <Text tone="secondary">
              {p.status === 'PAUSED'
                ? 'Plano pausado: nenhuma data nova será agendada até você retomar.'
                : 'Nenhuma data pela frente.'}
            </Text>
          ) : (
            <Card padded={false}>
              {p.upcoming.map((o, i) => (
                <OccurrenceRow
                  key={o.start}
                  o={o}
                  first={i === 0}
                  role={p.viewerRole}
                  busy={cmd.isPending}
                  onSkip={() => cmd.mutate({ kind: 'skip', start: o.start })}
                  onDecline={() => cmd.mutate({ kind: 'decline', start: o.start })}
                  onOthers={() =>
                    router.push({ pathname: '/category/[slug]', params: { slug: p.category.slug } })
                  }
                />
              ))}
            </Card>
          )}
        </View>

        <Banner
          tone="info"
          icon="Info"
          message={
            isClient
              ? 'Cada data vira um agendamento normal: você paga, pode cancelar e avalia separadamente. Novas datas aparecem com 2 semanas de antecedência. Pausar ou encerrar o plano não tem multa.'
              : `Você pode recusar uma data com pelo menos 7 dias de antecedência; ${p.client.firstName} recebe sugestões de outros profissionais só para aquele dia.`
          }
        />
        {error ? <Banner tone="danger" icon="Warning" message={error} /> : null}

        {can('RESUME') ? (
          <Button
            label="Retomar plano"
            icon="Play"
            fullWidth
            loading={cmd.isPending}
            onPress={() => cmd.mutate({ kind: 'resume' })}
          />
        ) : null}
        {can('PAUSE') ? (
          <Button
            label="Pausar plano"
            icon="Pause"
            variant="secondary"
            fullWidth
            disabled={cmd.isPending}
            onPress={() => cmd.mutate({ kind: 'pause' })}
          />
        ) : null}
        {can('CANCEL') || can('END') ? (
          confirmEnd ? (
            <Card variant="flat">
              <View style={{ gap: t.space[3] }}>
                <Text variant="bodyStrong">Encerrar o plano?</Text>
                <Text variant="bodySm" tone="secondary">
                  {isClient
                    ? 'Sem multa. Datas ainda não pagas são canceladas; as já pagas continuam e seguem a regra normal de cancelamento.'
                    : `Datas a partir de 7 dias são canceladas sem custo para ${p.client.firstName}; as mais próximas continuam com você.`}
                </Text>
                <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Manter"
                      variant="secondary"
                      fullWidth
                      onPress={() => setConfirmEnd(false)}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Encerrar"
                      variant="danger"
                      fullWidth
                      loading={cmd.isPending}
                      onPress={() =>
                        cmd.mutate(
                          { kind: isClient ? 'cancel' : 'end' },
                          { onSettled: () => setConfirmEnd(false) },
                        )
                      }
                    />
                  </View>
                </View>
              </View>
            </Card>
          ) : (
            <Button
              label="Encerrar plano"
              variant="ghost"
              fullWidth
              onPress={() => setConfirmEnd(true)}
            />
          )
        ) : null}
        {p.status === 'CANCELLED' && isClient ? (
          <Text variant="bodySm" tone="secondary" style={{ textAlign: 'center' }}>
            Quer voltar a atender com {firstName}? Contrate de novo pelo perfil e crie outro plano.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function OccurrenceRow({
  o,
  first,
  role,
  busy,
  onSkip,
  onDecline,
  onOthers,
}: {
  o: RecurringOccurrenceDto;
  first: boolean;
  role: 'CLIENT' | 'PROFESSIONAL';
  busy: boolean;
  onSkip: () => void;
  onDecline: () => void;
  onOthers: () => void;
}) {
  const t = useTheme();
  const s = occurrenceLabel(o, role);
  const gone = o.state === 'DECLINED' || o.state === 'UNAVAILABLE';
  const bookingId = o.bookingId;
  return (
    <View
      style={{
        padding: t.space[4],
        gap: t.space[3],
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
        <View style={{ flex: 1, gap: t.space[1] }}>
          <Text variant="bodyStrong">{formatSaoPaulo(o.start)}</Text>
          <Badge label={s.label} tone={s.tone} />
        </View>
        {bookingId && o.state === 'BOOKED' ? (
          <Button
            label="Ver"
            variant="ghost"
            onPress={() => router.push({ pathname: '/booking/[id]', params: { id: bookingId } })}
          />
        ) : null}
      </View>
      {o.canSkip || o.canDecline || (gone && role === 'CLIENT') ? (
        <View style={{ flexDirection: 'row', gap: t.space[2], flexWrap: 'wrap' }}>
          {o.canSkip ? (
            <Button
              label="Pular esta data"
              variant="secondary"
              disabled={busy}
              accessibilityLabel={`Pular ${formatSaoPaulo(o.start)}`}
              onPress={onSkip}
            />
          ) : null}
          {o.canDecline ? (
            <Button
              label="Não posso nesta data"
              variant="secondary"
              disabled={busy}
              accessibilityLabel={`Não posso em ${formatSaoPaulo(o.start)}`}
              onPress={onDecline}
            />
          ) : null}
          {gone && role === 'CLIENT' ? (
            <Button label="Ver outros profissionais" variant="secondary" onPress={onOthers} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
