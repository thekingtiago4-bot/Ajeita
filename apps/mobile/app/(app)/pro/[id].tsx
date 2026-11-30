import { bayesianRating, formatBRL, formatRating } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { demoPro } from '@/lib/demo';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Banner,
  BottomBar,
  Button,
  Card,
  EmptyState,
  Icon,
  PriceTag,
  RatingSummary,
  ScreenHeader,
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

export default function ProProfileScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const pro = demoPro(id ?? '');
  const [selected, setSelected] = useState(0);
  const [ctaPressed, setCtaPressed] = useState(false);

  if (!pro) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <EmptyState
          title="Perfil indisponível"
          actionLabel="Voltar ao início"
          onAction={() => router.replace('/')}
        />
      </SafeAreaView>
    );
  }
  const pkg = pro.packages[selected];
  const hasReviews = pro.ratingCount > 0;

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
          <Avatar name={pro.name} verified={pro.verified} size="lg" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Text variant="title1">{pro.name}</Text>
            {pro.verified ? (
              <Icon name="SealCheck" size={22} weight="fill" color={t.colors.primary} />
            ) : null}
          </View>
          <Text tone="secondary">
            {pro.craft} · {pro.distanceKm.toLocaleString('pt-BR')} km de você
          </Text>
          <View style={{ flexDirection: 'row', gap: t.space[2] }}>
            {pro.verified ? (
              <Badge label="Identidade verificada" tone="brand" icon="ShieldCheck" />
            ) : null}
            {!hasReviews ? <Badge label="Novo no Ajeita" tone="info" /> : null}
          </View>
        </View>

        <Card padded={false}>
          <View style={{ flexDirection: 'row' }}>
            <Stat
              value={
                hasReviews ? formatRating(bayesianRating(pro.ratingSum, pro.ratingCount)) : '—'
              }
              label={hasReviews ? `${pro.ratingCount} avaliações` : 'sem avaliações'}
            />
            <View
              style={{ width: 1, backgroundColor: t.colors.border, marginVertical: t.space[3] }}
            />
            <Stat value={pro.completedJobs.toLocaleString('pt-BR')} label="serviços feitos" />
            <View
              style={{ width: 1, backgroundColor: t.colors.border, marginVertical: t.space[3] }}
            />
            <Stat value={`${pro.responseMinutes} min`} label="tempo de resposta" />
          </View>
        </Card>

        <View style={{ gap: t.space[2] }}>
          <Text variant="title3">Sobre</Text>
          <Text tone="secondary">{pro.bio}</Text>
          <Text variant="bodySm" tone="secondary">
            {pro.yearsExperience} anos de experiência
          </Text>
        </View>

        <View style={{ gap: t.space[3] }}>
          <Text variant="title3">Pacotes com preço fechado</Text>
          {pro.packages.map((p, i) => {
            const active = i === selected;
            return (
              <Pressable
                key={p.title}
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
                  <Text variant="bodySm" tone="secondary">
                    {p.description}
                  </Text>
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

        <View style={{ gap: t.space[3] }}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Text variant="title3">Avaliações</Text>
            {hasReviews ? (
              <RatingSummary ratingSum={pro.ratingSum} ratingCount={pro.ratingCount} compact />
            ) : null}
          </View>
          {hasReviews ? (
            pro.reviews.map((r) => (
              <Card key={r.author} variant="raised">
                <View style={{ gap: t.space[2] }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text variant="bodySmStrong">{r.author}</Text>
                    <Text variant="caption" tone="secondary">
                      {r.when}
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
                  <Text variant="bodySm">{r.text}</Text>
                  <View style={{ flexDirection: 'row', gap: t.space[2], flexWrap: 'wrap' }}>
                    {r.tags.map((tag) => (
                      <Badge key={tag} label={tag} />
                    ))}
                  </View>
                </View>
              </Card>
            ))
          ) : (
            <Card variant="flat">
              <Text variant="bodySm" tone="secondary">
                Ainda sem avaliações. Profissionais novos passam pela mesma verificação de
                identidade.
              </Text>
            </Card>
          )}
        </View>

        <Text variant="caption" tone="secondary" align="center">
          Perfil de demonstração.
        </Text>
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
          <Text variant="caption" tone="secondary">
            {pkg?.title.split(' — ')[1] ?? 'a partir de'}
          </Text>
          <Text variant="title2" tabular>
            {formatBRL(pkg?.priceCents ?? pro.startingPriceCents)}
          </Text>
        </View>
        <Button label="Contratar" size="lg" onPress={() => setCtaPressed(true)} />
      </BottomBar>
    </SafeAreaView>
  );
}
