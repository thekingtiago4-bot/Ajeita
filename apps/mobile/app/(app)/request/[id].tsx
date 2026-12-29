import {
  formatBRL,
  formatSaoPaulo,
  multiDaySummary,
  type ProposalDto,
  type ProposalStagesDto,
} from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { requestStatusLabel } from '@/features/orders/labels';
import { useAcceptProposal, useCancelRequest, useRequest } from '@/features/orders/useOrders';
import { ApiError } from '@/lib/api-client';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  RatingSummary,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

export default function RequestScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: req, isPending, isError, refetch, isRefetching } = useRequest(id ?? '');
  useRefetchOnFocus(refetch);
  const accept = useAcceptProposal(id ?? '');
  const cancel = useCancelRequest(id ?? '');
  const [choosing, setChoosing] = useState<string | null>(null);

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
        <Skeleton height={160} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !req) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <ErrorState onRetry={() => void refetch()} />
      </SafeAreaView>
    );
  }

  const status = requestStatusLabel(req.status, req.proposalCount);
  const open = req.status === 'OPEN' || req.status === 'PROPOSALS_CLOSED';
  const acceptError =
    accept.error instanceof ApiError
      ? accept.error.message
      : accept.error
        ? 'Não foi possível contratar agora.'
        : null;

  const onAccept = (p: ProposalDto) => {
    setChoosing(p.id);
    accept.mutate(p.id, {
      onSuccess: ({ bookingId }) =>
        router.replace({ pathname: '/booking/[id]', params: { id: bookingId } }),
      onSettled: () => setChoosing(null),
    });
  };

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
        <ScreenHeader onBack={() => router.replace('/orders')} />
        <View style={{ gap: t.space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Icon name={req.category.icon} size={20} color={t.colors.primary} />
            <Text variant="bodySmStrong" tone="brand">
              {req.category.name}
            </Text>
          </View>
          <Text variant="title1">{req.title}</Text>
          <Badge label={status.label} tone={status.tone} />
        </View>

        <Card>
          <View style={{ gap: t.space[3] }}>
            <Text>{req.description}</Text>
            <Info
              icon="CalendarBlank"
              text={`Entre ${formatSaoPaulo(req.preferredStart, false)} e ${formatSaoPaulo(req.preferredEnd, false)}`}
            />
            {req.address ? (
              <Info
                icon="MapPin"
                text={`${req.address.street}, ${req.address.number} — ${req.address.district}`}
              />
            ) : null}
          </View>
        </Card>

        {req.status === 'BOOKED' && req.bookingId ? (
          <Button
            label="Ver agendamento"
            icon="ArrowRight"
            iconPosition="trailing"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/booking/[id]', params: { id: req.bookingId ?? '' } })
            }
          />
        ) : null}

        <View style={{ gap: t.space[3] }}>
          <Text variant="title3">
            Propostas {req.proposalCount > 0 ? `(${req.proposalCount} de ${req.maxProposals})` : ''}
          </Text>
          {acceptError ? <Banner tone="danger" icon="Warning" message={acceptError} /> : null}
          {req.proposals.length === 0 ? (
            <EmptyState
              icon="Timer"
              title={open ? 'Aguardando propostas' : 'Sem propostas'}
              body={
                open
                  ? 'Avisamos os profissionais da sua região. As propostas costumam chegar em poucas horas — puxe para atualizar.'
                  : 'Este pedido não recebeu propostas.'
              }
            />
          ) : (
            req.proposals.map((p) => (
              <Card key={p.id}>
                <View style={{ gap: t.space[3] }}>
                  <View style={{ flexDirection: 'row', gap: t.space[3] }}>
                    <Avatar
                      name={p.professional.displayName}
                      uri={p.professional.avatarUrl}
                      verified={p.professional.verified}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {p.professional.displayName}
                      </Text>
                      <RatingSummary
                        ratingSum={p.professional.ratingSum}
                        ratingCount={p.professional.ratingCount}
                        completedJobs={p.professional.completedJobs}
                      />
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="title2" tabular>
                        {formatBRL(p.priceCents)}
                      </Text>
                    </View>
                  </View>
                  <Info
                    icon="Clock"
                    text={`${p.multiDay ? 'Começa' : 'Pode ir'} ${formatSaoPaulo(p.proposedStart)}`}
                  />
                  {p.multiDay ? <ProposalStages md={p.multiDay} /> : null}
                  {p.message ? (
                    <Text variant="bodySm" tone="secondary">
                      “{p.message}”
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        label="Ver perfil"
                        variant="secondary"
                        fullWidth
                        onPress={() =>
                          router.push({ pathname: '/pro/[id]', params: { id: p.professional.id } })
                        }
                      />
                    </View>
                    {p.conversationId ? (
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Conversar"
                          variant="secondary"
                          icon="ChatCircle"
                          fullWidth
                          onPress={() =>
                            router.push({
                              pathname: '/conversation/[id]',
                              params: { id: p.conversationId ?? '' },
                            })
                          }
                        />
                      </View>
                    ) : null}
                    {open && p.status === 'SENT' ? (
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Contratar"
                          fullWidth
                          loading={choosing === p.id}
                          disabled={choosing !== null && choosing !== p.id}
                          onPress={() => onAccept(p)}
                        />
                      </View>
                    ) : null}
                  </View>
                  {p.status === 'EXPIRED' ? <Badge label="Proposta expirada" /> : null}
                </View>
              </Card>
            ))
          )}
        </View>

        {open ? (
          <Button
            label="Cancelar pedido"
            variant="ghost"
            fullWidth
            loading={cancel.isPending}
            onPress={() => cancel.mutate()}
          />
        ) : null}
        <Banner message="Você só paga ao contratar, pelo app. O valor fica guardado até você confirmar o serviço." />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Work days and stages of a multi-day proposal (PRODUCT §13). */
function ProposalStages({ md }: { md: ProposalStagesDto }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space[2] }}>
      <Info icon="ListChecks" text={multiDaySummary(md.workDays, md.stages.length)} />
      {md.stages.length > 1 ? (
        <View
          style={{
            gap: t.space[1],
            paddingLeft: t.space[3],
            borderLeftWidth: 2,
            borderLeftColor: t.colors.border,
          }}
        >
          {md.stages.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: t.space[2] }}>
              <Text variant="bodySm" style={{ flex: 1 }}>
                {i + 1}. {s.title} · {s.days} {s.days === 1 ? 'dia' : 'dias'}
              </Text>
              <Text variant="bodySm" tabular>
                {formatBRL(s.priceCents)}
              </Text>
            </View>
          ))}
          <Text variant="caption" tone="secondary">
            Você paga cada etapa antes de ela começar; o valor fica retido até você confirmar.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Info({
  icon,
  text,
}: {
  icon: 'CalendarBlank' | 'MapPin' | 'Clock' | 'ListChecks';
  text: string;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.space[2], alignItems: 'center' }}>
      <Icon name={icon} size={18} color={t.colors.textSecondary} />
      <Text variant="bodySm" tone="secondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}
