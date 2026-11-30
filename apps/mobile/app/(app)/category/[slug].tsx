import { bayesianRating } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { startingPriceOf, useCategories } from '@/features/catalog/useCategories';
import { demoProsFor } from '@/lib/demo';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  Banner,
  Button,
  Chip,
  EmptyState,
  Icon,
  PriceTag,
  ProCard,
  ScreenHeader,
  Text,
} from '@/ui';

type Sort = 'near' | 'rating' | 'price';
const sorts: Array<[Sort, string]> = [
  ['near', 'Mais perto'],
  ['rating', 'Melhor avaliados'],
  ['price', 'Menor preço'],
];

export default function CategoryScreen() {
  const t = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data = [] } = useCategories();
  const category = data.find((c) => c.slug === slug);
  const [sort, setSort] = useState<Sort>('near');
  const [ctaPressed, setCtaPressed] = useState(false);
  const urgent = category?.mode === 'URGENT';

  const pros = useMemo(() => {
    const list = [...demoProsFor(slug ?? '')];
    if (sort === 'rating')
      list.sort(
        (a, b) =>
          bayesianRating(b.ratingSum, b.ratingCount) - bayesianRating(a.ratingSum, a.ratingCount),
      );
    if (sort === 'price') list.sort((a, b) => a.startingPriceCents - b.startingPriceCents);
    return list;
  }, [slug, sort]);

  if (!category) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <EmptyState
          title="Serviço não encontrado"
          actionLabel="Ver todos os serviços"
          onAction={() => router.replace('/services')}
        />
      </SafeAreaView>
    );
  }

  const price = startingPriceOf(category.slug);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <FlatList
        data={pros}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          paddingBottom: t.space[8],
          gap: t.space[3],
        }}
        ListHeaderComponent={
          <View style={{ gap: t.space[5], marginBottom: t.space[2] }}>
            <ScreenHeader />
            <View style={{ flexDirection: 'row', gap: t.space[4], alignItems: 'center' }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: t.radius.lg,
                  backgroundColor: t.colors.primarySubtle,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={category.icon} size={32} color={t.colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="title1">{category.name}</Text>
                <Text variant="bodySm" tone="secondary">
                  {category.description}
                </Text>
              </View>
            </View>

            <View
              style={{
                backgroundColor: t.colors.surface,
                borderRadius: t.radius.lg,
                borderWidth: 1,
                borderColor: t.colors.border,
                padding: t.space[4],
                gap: t.space[3],
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: t.space[3],
                }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  {urgent ? (
                    <Badge label="Atendimento na hora" tone="warning" icon="Lightning" />
                  ) : null}
                  <Text variant="bodyStrong">
                    {urgent ? 'Chame quem está mais perto' : 'Receba até 5 propostas'}
                  </Text>
                  <Text variant="bodySm" tone="secondary">
                    {urgent
                      ? 'Você vê a faixa de preço antes de confirmar e acompanha o profissional no mapa.'
                      : 'Descreva o serviço e compare preço, nota e distância. Grátis e sem compromisso.'}
                  </Text>
                </View>
                {price !== undefined ? (
                  <PriceTag cents={price} label="a partir de" size="sm" />
                ) : null}
              </View>
              <Button
                label={urgent ? `Chamar ${category.name.toLowerCase()} agora` : 'Pedir orçamentos'}
                fullWidth
                icon={urgent ? 'Lightning' : 'ArrowRight'}
                iconPosition={urgent ? 'leading' : 'trailing'}
                onPress={() => setCtaPressed(true)}
              />
              {ctaPressed ? (
                <Banner
                  tone="info"
                  icon="Info"
                  message="A contratação pelo app chega na próxima atualização. Você será avisado."
                />
              ) : null}
            </View>

            <View style={{ gap: t.space[3] }}>
              <Text variant="title3">Profissionais na sua região</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: t.space[2], paddingHorizontal: t.size.screenGutter }}
                style={{ marginHorizontal: -t.size.screenGutter }}
              >
                {sorts.map(([key, label]) => (
                  <Chip
                    key={key}
                    label={label}
                    selected={sort === key}
                    onPress={() => setSort(key)}
                  />
                ))}
              </ScrollView>
              <Text variant="caption" tone="secondary">
                Prévia com perfis de demonstração — a busca real por proximidade entra na próxima
                etapa.
              </Text>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <ProCard
            pro={item}
            onPress={() => router.push({ pathname: '/pro/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          <EmptyState title="Ninguém por aqui ainda" body="Estamos chegando na sua região." />
        }
      />
    </SafeAreaView>
  );
}
