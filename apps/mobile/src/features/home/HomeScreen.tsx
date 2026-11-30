import { formatAddressLine, URGENT_SHORTCUTS } from '@ajeita/shared';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useDefaultAddress } from '@/features/addresses/useAddresses';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCategories } from '@/features/catalog/useCategories';
import { ApproximateNotice, CardsSkeleton, NeedsAddress } from '@/features/search/SearchStates';
import { toCard, useProfessionalSearch, useSearchOrigin } from '@/features/search/useSearch';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, CategoryTile, Icon, ProCard, Screen, Section, Text } from '@/ui';

const FEATURED = [
  'faxina',
  'marido-de-aluguel',
  'eletricista',
  'encanador',
  'piscina',
  'jardinagem',
  'pintura',
  'montagem-moveis',
];

function greeting(date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function HomeScreen() {
  const t = useTheme();
  const { me } = useAuth();
  const address = useDefaultAddress();
  const { data: categories = [] } = useCategories();
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const urgent = URGENT_SHORTCUTS.map((s) => bySlug.get(s)).filter((c) => c !== undefined);
  const featured = FEATURED.map((s) => bySlug.get(s)).filter((c) => c !== undefined);
  const firstName = me?.name?.split(' ')[0];
  const { origin, approximate } = useSearchOrigin();
  const nearby = useProfessionalSearch({ origin, sort: 'relevance', limit: 3 });
  const top = nearby.data?.pages[0]?.items ?? [];

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: t.space[3],
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            address ? `Endereço: ${formatAddressLine(address)}. Trocar` : 'Adicionar endereço'
          }
          onPress={() => router.push(address ? '/addresses' : '/addresses/new')}
          style={{ flexShrink: 1 }}
        >
          <Text variant="overline" tone="secondary">
            {address ? 'Atender em' : 'Onde é o serviço?'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="MapPin" size={18} color={t.colors.primary} weight="fill" />
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {address ? `${address.street}, ${address.number}` : 'Adicionar endereço'}
            </Text>
            <Icon name="CaretRight" size={14} color={t.colors.textSecondary} />
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Notificações"
          hitSlop={8}
          style={{ padding: t.space[2] }}
        >
          <Icon name="Bell" />
        </Pressable>
      </View>

      <View style={{ gap: t.space[4] }}>
        <Text variant="title1">
          {firstName ? `${greeting()}, ${firstName}.` : `${greeting()}.`}
          {'\n'}O que vamos ajeitar hoje?
        </Text>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Buscar serviço"
          onPress={() => router.push('/services')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.space[3],
            minHeight: t.size.buttonLg,
            paddingHorizontal: t.space[4],
            borderRadius: t.radius.md,
            backgroundColor: t.colors.surface,
            borderWidth: 1.5,
            borderColor: t.colors.borderStrong,
          }}
        >
          <Icon name="MagnifyingGlass" color={t.colors.textSecondary} />
          <Text tone="secondary">Diarista, eletricista, guincho…</Text>
        </Pressable>
      </View>

      <View
        style={{
          backgroundColor: t.colors.primary,
          borderRadius: t.radius.lg,
          padding: t.space[4],
          gap: t.space[3],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name="Lightning" size={20} color={t.colors.accent} weight="fill" />
          <Text variant="title3" tone="inverse">
            Precisa agora?
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {urgent.map((c) => (
            <Pressable
              key={c.slug}
              accessibilityRole="button"
              accessibilityLabel={`${c.name} agora`}
              onPress={() =>
                router.push({ pathname: '/category/[slug]', params: { slug: c.slug } })
              }
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.space[2],
                minHeight: 44,
                paddingHorizontal: t.space[3],
                borderRadius: t.radius.sm,
                backgroundColor: pressed ? t.colors.primaryPressed : 'rgba(255,255,255,0.12)',
              })}
            >
              <Icon name={c.icon} size={20} color={t.colors.textInverse} />
              <Text variant="bodySmStrong" tone="inverse">
                {c.name}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Section
        title="Serviços"
        action={
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/services')}
            hitSlop={8}
          >
            <Text variant="bodySmStrong" tone="brand">
              Ver todos ({categories.length})
            </Text>
          </Pressable>
        }
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: t.space[4] }}>
          {featured.map((c) => (
            <View key={c.slug} style={{ width: '25%' }}>
              <CategoryTile
                name={c.name}
                icon={c.icon}
                onPress={() =>
                  router.push({ pathname: '/category/[slug]', params: { slug: c.slug } })
                }
              />
            </View>
          ))}
        </View>
      </Section>

      <Section title="Bem avaliados perto de você">
        {!origin ? (
          <NeedsAddress />
        ) : nearby.isPending ? (
          <CardsSkeleton />
        ) : top.length === 0 ? (
          <Text tone="secondary">
            Ainda não temos profissionais atendendo seu endereço. Estamos chegando na sua região.
          </Text>
        ) : (
          <View style={{ gap: t.space[3] }}>
            {approximate ? <ApproximateNotice /> : null}
            {top.map((p) => (
              <ProCard
                key={p.id}
                pro={toCard(p)}
                onPress={() => router.push({ pathname: '/pro/[id]', params: { id: p.id } })}
              />
            ))}
          </View>
        )}
      </Section>

      <Banner message="Você paga pelo app. O valor só é liberado para o profissional quando você confirmar o serviço." />
    </Screen>
  );
}
