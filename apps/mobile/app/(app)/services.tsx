import { type ServiceCategoryDto } from '@ajeita/shared';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { SectionList, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCategories } from '@/features/catalog/useCategories';
import { useTheme } from '@/theme/ThemeProvider';
import { EmptyState, Icon, ListItem, ScreenHeader, Text, webNoOutline } from '@/ui';

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export default function ServicesScreen() {
  const t = useTheme();
  const { data = [] } = useCategories();
  const [q, setQ] = useState('');

  const sections = useMemo(() => {
    const term = normalize(q.trim());
    const match = (c: ServiceCategoryDto) =>
      !term ||
      normalize(c.name).includes(term) ||
      normalize(c.description).includes(term) ||
      normalize(c.group.name).includes(term);
    const groups = new Map<string, { title: string; data: ServiceCategoryDto[] }>();
    for (const c of data.filter(match)) {
      const g = groups.get(c.group.slug) ?? { title: c.group.name, data: [] };
      g.data.push(c);
      groups.set(c.group.slug, g);
    }
    return [...groups.values()];
  }, [data, q]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View
        style={{
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[3],
          paddingBottom: t.space[3],
        }}
      >
        <ScreenHeader title="Todos os serviços" />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.space[3],
            minHeight: t.size.buttonLg,
            paddingHorizontal: t.space[4],
            borderRadius: t.radius.md,
            backgroundColor: t.colors.surface,
            borderWidth: 2,
            borderColor: t.colors.primary,
          }}
        >
          <Icon name="MagnifyingGlass" color={t.colors.textSecondary} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder="Buscar serviço"
            placeholderTextColor={t.colors.textDisabled}
            accessibilityLabel="Buscar serviço"
            returnKeyType="search"
            style={[t.text.body, { flex: 1, color: t.colors.text }, webNoOutline]}
          />
        </View>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.slug}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          paddingBottom: t.space[8],
        }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text
            variant="overline"
            tone="secondary"
            style={{ marginTop: t.space[5], marginBottom: t.space[1] }}
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => (
          <ListItem
            icon={item.icon}
            title={item.name}
            subtitle={item.mode === 'URGENT' ? 'Atendimento na hora' : item.description}
            onPress={() =>
              router.push({ pathname: '/category/[slug]', params: { slug: item.slug } })
            }
          />
        )}
        ListEmptyComponent={
          <EmptyState
            title="Nada encontrado"
            body={`Não achamos “${q}”. Tente outro nome, como “faxina” ou “pneu”.`}
          />
        }
      />
    </SafeAreaView>
  );
}
