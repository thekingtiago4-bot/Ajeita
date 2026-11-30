import { type AvailabilitySlotDto, WEEKDAY_LABELS } from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAvailability, useSaveAvailability } from '@/features/pro/usePro';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, BottomBar, Button, Chip, ScreenHeader, Skeleton, Text } from '@/ui';

type Range = [number, number];
const PRESETS: Array<{ key: string; label: string; ranges: Range[] }> = [
  { key: 'off', label: 'Folga', ranges: [] },
  { key: 'morning', label: 'Manhã', ranges: [[480, 720]] },
  { key: 'afternoon', label: 'Tarde', ranges: [[780, 1080]] },
  {
    key: 'business',
    label: 'Comercial',
    ranges: [
      [480, 720],
      [780, 1080],
    ],
  },
  { key: 'full', label: 'Dia todo', ranges: [[420, 1200]] },
];
const HINT: Record<string, string> = {
  off: '',
  morning: '08:00–12:00',
  afternoon: '13:00–18:00',
  business: '08:00–12:00 e 13:00–18:00',
  full: '07:00–20:00',
};
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function presetOf(slots: AvailabilitySlotDto[]): string {
  const ranges = slots
    .map((s) => `${s.startMinute}-${s.endMinute}`)
    .sort()
    .join(',');
  return (
    PRESETS.find(
      (p) =>
        p.ranges
          .map(([a, b]) => `${a}-${b}`)
          .sort()
          .join(',') === ranges,
    )?.key ?? 'custom'
  );
}

function initialState(data: AvailabilitySlotDto[]) {
  const week: Record<number, string> = {};
  const custom: Record<number, AvailabilitySlotDto[]> = {};
  for (let d = 0; d < 7; d++) {
    const daySlots = data.filter((s) => s.weekday === d);
    week[d] = presetOf(daySlots);
    if (week[d] === 'custom') custom[d] = daySlots;
  }
  return { week, custom };
}

export default function AvailabilityScreen() {
  const t = useTheme();
  const { data } = useAvailability();
  if (!data) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          padding: t.size.screenGutter,
          gap: t.space[4],
        }}
      >
        <ScreenHeader title="Seus horários" />
        <Skeleton height={300} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  return <AvailabilityEditor initial={data} />;
}

function AvailabilityEditor({ initial }: { initial: AvailabilitySlotDto[] }) {
  const t = useTheme();
  const save = useSaveAvailability();
  const [{ week: initialWeek, custom }] = useState(() => initialState(initial));
  const [week, setWeek] = useState<Record<number, string>>(initialWeek);

  const slots = (): AvailabilitySlotDto[] =>
    ORDER.flatMap((d) => {
      const key = week[d] ?? 'off';
      if (key === 'custom') return custom[d] ?? [];
      return (PRESETS.find((p) => p.key === key)?.ranges ?? []).map(([startMinute, endMinute]) => ({
        weekday: d,
        startMinute,
        endMinute,
      }));
    });

  const weekdaysLikeMonday = () =>
    setWeek((w) => ({
      ...w,
      2: w[1] ?? 'off',
      3: w[1] ?? 'off',
      4: w[1] ?? 'off',
      5: w[1] ?? 'off',
    }));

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
      >
        <ScreenHeader title="Seus horários" />
        <Text tone="secondary">
          Clientes só podem agendar pacotes nos horários marcados. Pedidos de orçamento chegam a
          qualquer hora.
        </Text>
        {ORDER.map((d) => (
          <View key={d} style={{ gap: t.space[2] }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <Text variant="bodyStrong">{WEEKDAY_LABELS[d]}</Text>
              <Text variant="caption" tone="secondary">
                {week[d] === 'custom' ? 'Personalizado' : HINT[week[d] ?? 'off']}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
              {PRESETS.map((p) => (
                <Chip
                  key={p.key}
                  label={p.label}
                  selected={(week[d] ?? 'off') === p.key}
                  onPress={() => setWeek((w) => ({ ...w, [d]: p.key }))}
                />
              ))}
            </View>
            {d === 1 ? (
              <Pressable
                accessibilityRole="button"
                onPress={weekdaysLikeMonday}
                hitSlop={8}
                style={{ alignSelf: 'flex-start', paddingVertical: t.space[1] }}
              >
                <Text variant="bodySmStrong" tone="brand">
                  Repetir para terça a sexta
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {save.error ? (
          <Banner
            tone="danger"
            icon="Warning"
            message={
              save.error instanceof ApiError ? save.error.message : 'Não foi possível salvar.'
            }
          />
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button
          fullWidth
          label="Salvar horários"
          size="lg"
          loading={save.isPending}
          onPress={() => save.mutate({ slots: slots() }, { onSuccess: () => router.back() })}
        />
      </BottomBar>
    </SafeAreaView>
  );
}
