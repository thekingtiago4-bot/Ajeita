import { formatBRL, formatSaoPaulo } from '@ajeita/shared';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOpportunities } from '@/features/orders/useOrders';
import { useProProfile } from '@/features/pro/usePro';
import { useRefetchOnFocus } from '@/lib/useRefetchOnFocus';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, Banner, Card, EmptyState, ErrorState, Icon, Skeleton, Text } from '@/ui';

export default function OpportunitiesTab() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const { data, isPending, isError, refetch, isRefetching } = useOpportunities();
  useRefetchOnFocus(refetch);
  const services = profile?.categories.map((c) => c.name).join(', ');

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
          gap: t.space[4],
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={t.colors.primary}
          />
        }
      >
        <Text variant="title1">Pedidos na sua área</Text>
        {profile ? (
          <Text variant="bodySm" tone="secondary">
            {services} · até {profile.serviceRadiusKm} km
          </Text>
        ) : null}
        {isPending ? (
          <View style={{ gap: t.space[3] }}>
            <Skeleton height={120} radius={t.radius.lg} />
            <Skeleton height={120} radius={t.radius.lg} />
          </View>
        ) : isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (data ?? []).length === 0 ? (
          <EmptyState
            icon="Lightning"
            title="Nenhum pedido agora"
            body="Novos pedidos de orçamento da sua região aparecem aqui. Puxe para atualizar."
          />
        ) : (
          (data ?? []).map((o) => (
            <Card
              key={o.id}
              onPress={() => router.push({ pathname: '/opportunity/[id]', params: { id: o.id } })}
              accessibilityLabel={`${o.title}, ${o.district ?? ''}`}
            >
              <View style={{ gap: t.space[2] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
                  <Icon name={o.category.icon} size={18} color={t.colors.primary} />
                  <Text variant="caption" tone="brand" style={{ flex: 1 }}>
                    {o.category.name.toUpperCase()}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {o.distanceKm.toLocaleString('pt-BR')} km
                  </Text>
                </View>
                <Text variant="bodyStrong">{o.title}</Text>
                <Text variant="bodySm" tone="secondary" numberOfLines={2}>
                  {o.description}
                </Text>
                <Text variant="caption" tone="secondary">
                  {o.district ?? o.city ?? ''} · até {formatSaoPaulo(o.preferredEnd, false)}
                  {o.budgetHintCents ? ` · orçamento ~${formatBRL(o.budgetHintCents)}` : ''}
                </Text>
                <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                  {o.myProposal ? (
                    <Badge
                      label={
                        o.myProposal.status === 'ACCEPTED'
                          ? 'Você foi contratado'
                          : `Sua proposta: ${formatBRL(o.myProposal.priceCents)}`
                      }
                      tone={o.myProposal.status === 'ACCEPTED' ? 'success' : 'brand'}
                    />
                  ) : (
                    <Badge
                      label={`${o.proposalCount} de ${o.maxProposals} propostas`}
                      tone={o.proposalCount === 0 ? 'info' : 'neutral'}
                    />
                  )}
                </View>
              </View>
            </Card>
          ))
        )}
        <Banner
          tone="brand"
          icon="HandCoins"
          message="Enviar proposta é grátis. A comissão só é cobrada quando o serviço é concluído."
        />
      </ScrollView>
    </SafeAreaView>
  );
}
