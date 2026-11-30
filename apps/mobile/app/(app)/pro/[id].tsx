import { bayesianRating, formatBRL, formatRating } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { summarizeAvailability } from '@/features/pro/availabilitySummary';
import { usePublicProfessional, useSearchOrigin } from '@/features/search/useSearch';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Banner,
  BottomBar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  PriceTag,
  RatingSummary,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

function Stat({ value, label }: { value: string; label: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: t.space[3] }}>
      <Text variant="title2" tabular>
        {value}
      </Text>
      <Text variant="caption" tone="secondary" align="center">
        {label}
      </Text>
    </View>
  );
}

const duration = (min: number) =>
  min < 60
    ? `${min} min`
    : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;
const memberSince = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  });

export default function ProProfileScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { origin } = useSearchOrigin();
  const { data: pro, isPending, isError, error, refetch } = usePublicProfessional(id ?? '', origin);
  const [selected, setSelected] = useState(0);
  const [ctaPressed, setCtaPressed] = useState(false);

  if (isPending) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[4],
        }}
      >
        <ScreenHeader />
        <View style={{ alignItems: 'center', gap: t.space[3] }}>
          <Skeleton width={78} height={78} radius={39} />
          <Skeleton width="55%" height={24} />
          <Skeleton width="40%" />
        </View>
        <Skeleton height={80} radius={t.radius.lg} />
        <Skeleton height={140} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !pro) {
    const gone = error instanceof ApiError && error.code === 'PROFESSIONAL_NOT_FOUND';
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        {gone ? (
          <EmptyState
            title="Perfil indisponível"
            body="Este profissional não está atendendo pelo Ajeita no momento."
            actionLabel="Voltar ao início"
            onAction={() => router.replace('/')}
          />
        ) : (
          <ErrorState onRetry={() => void refetch()} />
        )}
      </SafeAreaView>
    );
  }

  const pkg = pro.packages[selected];
  const hasReviews = pro.ratingCount > 0;
  const crafts = pro.categories.map((c) => c.name).join(' · ');

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          paddingBottom: t.space[8],
          gap: t.space[6],
        }}
      >
        <ScreenHeader />
        <View style={{ alignItems: 'center', gap: t.space[2] }}>
          <Avatar name={pro.displayName} uri={pro.avatarUrl} verified={pro.verified} size="lg" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Text variant="title1" align="center">
              {pro.displayName}
            </Text>
            {pro.verified ? (
              <Icon name="SealCheck" size={22} weight="fill" color={t.colors.primary} />
            ) : null}
          </View>
          <Text tone="secondary" align="center">
            {crafts}
            {pro.distanceKm !== null
              ? ` · ${pro.distanceKm.toLocaleString('pt-BR')} km de você`
              : ''}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              gap: t.space[2],
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {pro.verified ? (
              <Badge label="Identidade verificada" tone="brand" icon="ShieldCheck" />
            ) : null}
            {pro.completedJobs < 10 ? <Badge label="Novo no Ajeita" tone="info" /> : null}
          </View>
        </View>

        <Card padded={false}>
          <View style={{ flexDirection: 'row' }}>
            <Stat
              value={
                hasReviews ? formatRating(bayesianRating(pro.ratingSum, pro.ratingCount)) : '—'
              }
              label={
                hasReviews
                  ? `${pro.ratingCount.toLocaleString('pt-BR')} avaliações`
                  : 'sem avaliações'
              }
            />
            <View
              style={{ width: 1, backgroundColor: t.colors.border, marginVertical: t.space[3] }}
            />
            <Stat value={pro.completedJobs.toLocaleString('pt-BR')} label="serviços feitos" />
            <View
              style={{ width: 1, backgroundColor: t.colors.border, marginVertical: t.space[3] }}
            />
            <Stat
              value={pro.avgResponseMin !== null ? `${pro.avgResponseMin} min` : '—'}
              label="tempo de resposta"
            />
          </View>
        </Card>

        <View style={{ gap: t.space[2] }}>
          <Text variant="title3">Sobre</Text>
          {pro.bio ? <Text tone="secondary">{pro.bio}</Text> : null}
          <View style={{ gap: t.space[2], marginTop: t.space[1] }}>
            <InfoRow icon="Clock" text={summarizeAvailability(pro.availability)} />
            <InfoRow
              icon="MapPin"
              text={`Atende até ${pro.serviceRadiusKm} km do ponto de partida`}
            />
            <InfoRow
              icon="CalendarBlank"
              text={`No Ajeita desde ${memberSince(pro.memberSince)}`}
            />
          </View>
        </View>

        {pro.packages.length > 0 ? (
          <View style={{ gap: t.space[3] }}>
            <Text variant="title3">Pacotes com preço fechado</Text>
            {pro.packages.map((p, i) => {
              const active = i === selected;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelected(i)}
                  style={{
                    borderRadius: t.radius.lg,
                    borderWidth: active ? 2 : 1,
                    borderColor: active ? t.colors.primary : t.colors.border,
                    backgroundColor: active ? t.colors.primarySubtle : t.colors.surface,
                    padding: t.space[4],
                    flexDirection: 'row',
                    gap: t.space[3],
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong">{p.title}</Text>
                    {p.description ? (
                      <Text variant="bodySm" tone="secondary">
                        {p.description}
                      </Text>
                    ) : null}
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}
                    >
                      <Icon name="Timer" size={14} color={t.colors.textSecondary} />
                      <Text variant="caption" tone="secondary">
                        cerca de {duration(p.durationMin)}
                      </Text>
                    </View>
                  </View>
                  <PriceTag cents={p.priceCents} size="sm" />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={{ gap: t.space[3] }}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Text variant="title3">Avaliações</Text>
            {hasReviews ? (
              <RatingSummary ratingSum={pro.ratingSum} ratingCount={pro.ratingCount} compact />
            ) : null}
          </View>
          {pro.reviews.length > 0 ? (
            pro.reviews.map((r) => (
              <Card key={r.id}>
                <View style={{ gap: t.space[2] }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text variant="bodySmStrong">{r.authorFirstName}</Text>
                    <Text variant="caption" tone="secondary">
                      {new Date(r.publishedAt).toLocaleDateString('pt-BR')}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Icon
                        key={i}
                        name="Star"
                        size={14}
                        weight="fill"
                        color={i < r.rating ? t.colors.accent : t.colors.border}
                      />
                    ))}
                  </View>
                  {r.comment ? <Text variant="bodySm">{r.comment}</Text> : null}
                </View>
              </Card>
            ))
          ) : (
            <Card variant="flat">
              <Text variant="bodySm" tone="secondary">
                {hasReviews
                  ? 'Os comentários aparecem aqui assim que forem publicados.'
                  : 'Ainda sem avaliações. Profissionais novos passam pela mesma verificação de identidade.'}
              </Text>
            </Card>
          )}
        </View>
      </ScrollView>
      {ctaPressed ? (
        <View style={{ paddingHorizontal: t.size.screenGutter, paddingBottom: t.space[2] }}>
          <Banner
            tone="info"
            icon="Info"
            message="A contratação pelo app chega na próxima atualização."
          />
        </View>
      ) : null}
      <BottomBar row>
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {pkg ? pkg.title : 'Orçamento sem compromisso'}
          </Text>
          <Text variant="title2" tabular>
            {pkg ? formatBRL(pkg.priceCents) : 'Sob consulta'}
          </Text>
        </View>
        <Button
          label={pkg ? 'Contratar' : 'Pedir orçamento'}
          size="lg"
          onPress={() => setCtaPressed(true)}
        />
      </BottomBar>
    </SafeAreaView>
  );
}

function InfoRow({ icon, text }: { icon: 'Clock' | 'MapPin' | 'CalendarBlank'; text: string }) {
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
