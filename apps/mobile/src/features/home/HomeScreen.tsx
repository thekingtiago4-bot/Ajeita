import { findCategory, SERVICE_CATALOG, URGENT_SHORTCUTS } from '@ajeita/shared';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';
import { DEMO_PROS } from '@/lib/demo';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, CategoryTile, Icon, ProCard, Screen, Section, Text } from '@/ui';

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

export function HomeScreen() {
  const t = useTheme();
  const urgent = URGENT_SHORTCUTS.map((s) => findCategory(s)).filter((c) => c !== undefined);
  const featured = FEATURED.map((s) => findCategory(s)).filter((c) => c !== undefined);
  const categoryCount = SERVICE_CATALOG.reduce((n, g) => n + g.categories.length, 0);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Trocar endereço"
          style={{ flexShrink: 1 }}
        >
          <Text variant="overline" tone="secondary">
            Atender em
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="MapPin" size={18} color={t.colors.primary} weight="fill" />
            <Text variant="bodyStrong" numberOfLines={1}>
              Rua das Acácias, 120
            </Text>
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
        <Text variant="title1">O que vamos ajeitar hoje?</Text>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Buscar serviço"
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
          <Text variant="bodySmStrong" tone="brand">
            Ver todos ({categoryCount})
          </Text>
        }
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: t.space[4] }}>
          {featured.map((c) => (
            <View key={c.slug} style={{ width: '25%' }}>
              <CategoryTile name={c.name} icon={c.icon} />
            </View>
          ))}
        </View>
      </Section>

      <Section title="Bem avaliados perto de você">
        <View style={{ gap: t.space[3] }}>
          {DEMO_PROS.map((p) => (
            <ProCard key={p.id} pro={p} />
          ))}
        </View>
      </Section>

      {__DEV__ ? (
        <Link href="/design-system" asChild>
          <Button label="Abrir galeria do design system" variant="ghost" icon="Sparkle" />
        </Link>
      ) : null}
    </Screen>
  );
}
