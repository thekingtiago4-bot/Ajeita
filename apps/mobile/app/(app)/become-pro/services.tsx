import { MAX_PRO_CATEGORIES, type ServiceCategoryDto } from '@ajeita/shared';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useCategories } from '@/features/catalog/useCategories';
import { StepScreen } from '@/features/pro/StepScreen';
import { useProProfile, useUpdatePro } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, Icon, Text } from '@/ui';

const EXPERIENCE: Array<[number, string]> = [
  [1, 'Até 1 ano'],
  [3, '2 a 5 anos'],
  [8, '6 a 10 anos'],
  [12, 'Mais de 10'],
];
const bucket = (years: number) =>
  EXPERIENCE.reduce((best, [v]) => (Math.abs(v - years) < Math.abs(best - years) ? v : best), 1);

export default function ServicesStep() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const { data: categories = [] } = useCategories();
  const update = useUpdatePro();
  const [selected, setSelected] = useState<Map<string, number>>(
    () => new Map(profile?.categories.map((c) => [c.slug, bucket(c.yearsExperience)]) ?? []),
  );

  const groups = useMemo(() => {
    const m = new Map<string, { name: string; items: ServiceCategoryDto[] }>();
    for (const c of categories) {
      const g = m.get(c.group.slug) ?? { name: c.group.name, items: [] };
      g.items.push(c);
      m.set(c.group.slug, g);
    }
    return [...m.values()];
  }, [categories]);

  const toggle = (slug: string) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(slug)) next.delete(slug);
      else if (next.size < MAX_PRO_CATEGORIES) next.set(slug, 1);
      return next;
    });

  const full = selected.size >= MAX_PRO_CATEGORIES;

  return (
    <StepScreen
      step="Etapa 2 de 4"
      title="Serviços que você faz"
      subtitle={`Escolha até ${MAX_PRO_CATEGORIES}. Você recebe pedidos só destes serviços.`}
      canSave={selected.size > 0}
      saving={update.isPending}
      error={update.error}
      onSave={() =>
        update.mutate(
          {
            categories: [...selected].map(([slug, yearsExperience]) => ({ slug, yearsExperience })),
          },
          { onSuccess: () => router.back() },
        )
      }
    >
      <Text variant="bodySmStrong" tone={full ? 'brand' : 'secondary'}>
        {selected.size} de {MAX_PRO_CATEGORIES} escolhidos
      </Text>
      {groups.map((g) => (
        <View key={g.name} style={{ gap: t.space[2] }}>
          <Text variant="overline" tone="secondary">
            {g.name}
          </Text>
          {g.items.map((c) => {
            const on = selected.has(c.slug);
            const disabled = !on && full;
            return (
              <View
                key={c.slug}
                style={{
                  borderRadius: t.radius.lg,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? t.colors.primary : t.colors.border,
                  backgroundColor: on ? t.colors.primarySubtle : t.colors.surface,
                  opacity: disabled ? 0.5 : 1,
                }}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled }}
                  accessibilityLabel={c.name}
                  disabled={disabled}
                  onPress={() => toggle(c.slug)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.space[3],
                    padding: t.space[4],
                  }}
                >
                  <Icon name={c.icon} color={t.colors.primary} />
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {c.name}
                  </Text>
                  <Icon
                    name={on ? 'Check' : 'Plus'}
                    size={20}
                    weight="bold"
                    color={on ? t.colors.primary : t.colors.textSecondary}
                  />
                </Pressable>
                {on ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: t.space[2],
                      paddingHorizontal: t.space[4],
                      paddingBottom: t.space[4],
                    }}
                  >
                    {EXPERIENCE.map(([years, label]) => (
                      <Chip
                        key={years}
                        label={label}
                        selected={selected.get(c.slug) === years}
                        onPress={() => setSelected((prev) => new Map(prev).set(c.slug, years))}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </StepScreen>
  );
}
