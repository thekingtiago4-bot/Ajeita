import { type SearchSort } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { startingPriceOf, useCategories } from '@/features/catalog/useCategories';
import { ApproximateNotice, CardsSkeleton, NeedsAddress } from '@/features/search/SearchStates';
import { toCard, useProfessionalSearch, useSearchOrigin } from '@/features/search/useSearch';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  Banner,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  PriceTag,
  ProCard,
  ScreenHeader,
  Text,
} from '@/ui';

const sorts: Array<[SearchSort, string]> = [
  ['relevance', 'Recomendados'],
  ['distance', 'Mais perto'],
  ['rating', 'Melhor avaliados'],
  ['price', 'Menor preço'],
];

export default function CategoryScreen() {
  const t = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { data: categories = [] } = useCategories();
  const category = categories.find((c) => c.slug === slug);
  const [sort, setSort] = useState<SearchSort>('relevance');
  const [ctaPressed, setCtaPressed] = useState(false);
  const { origin, approximate } = useSearchOrigin();
  const search = useProfessionalSearch({ origin, category: slug, sort });
  const pros = useMemo(() => search.data?.pages.flatMap((p) => p.items) ?? [], [search.data]);
  const total = search.data?.pages[0]?.total ?? 0;
  const urgent = category?.mode === 'URGENT';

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

  const listEmpty = !origin ? (
    <NeedsAddress />
  ) : search.isPending ? (
    <CardsSkeleton />
  ) : search.isError ? (
    <ErrorState onRetry={() => void search.refetch()} />
  ) : (
    <EmptyState
      icon="MapPin"
      title="Ainda não há profissionais aqui"
      body={`Nenhum profissional de ${category.name.toLowerCase()} atende o seu endereço por enquanto. Estamos chegando na sua região.`}
    />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <FlatList
        data={origin ? pros : []}
        keyExtractor={(p) => p.id}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
        }}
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
                onPress={() =>
                  urgent
                    ? setCtaPressed(true)
                    : router.push({ pathname: '/request/new', params: { category: category.slug } })
                }
              />
              {ctaPressed ? (
                <Banner
                  tone="info"
                  icon="Info"
                  message="O chamado urgente com acompanhamento em tempo real chega na próxima atualização."
                />
              ) : null}
            </View>

            {origin ? (
              <View style={{ gap: t.space[3] }}>
                <Text variant="title3">
                  {search.isSuccess
                    ? total === 0
                      ? 'Profissionais na sua região'
                      : `${total} ${total === 1 ? 'profissional atende' : 'profissionais atendem'} seu endereço`
                    : 'Profissionais na sua região'}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{
                    gap: t.space[2],
                    paddingHorizontal: t.size.screenGutter,
                  }}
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
                {approximate ? <ApproximateNotice /> : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <ProCard
            pro={toCard(item)}
            onPress={() => router.push({ pathname: '/pro/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          search.isFetchingNextPage ? (
            <ActivityIndicator color={t.colors.primary} style={{ marginTop: t.space[4] }} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}
