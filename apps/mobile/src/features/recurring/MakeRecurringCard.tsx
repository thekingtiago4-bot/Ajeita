import {
  type BookingDto,
  FREQUENCY_LABEL,
  formatSaoPaulo,
  MIN_LEAD_TIME_MS,
  occurrencesBetween,
  RECURRING_FREQUENCIES,
  type RecurringFrequency,
} from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Card, Chip, Icon, Text } from '@/ui';
import { useCreateRecurringPlan } from './useRecurring';

/** Completed booking → recurring plan (PRODUCT §14). Same professional, weekday and time. */
export function MakeRecurringCard({ b }: { b: BookingDto }) {
  const t = useTheme();
  const [frequency, setFrequency] = useState<RecurringFrequency>('WEEKLY');
  const create = useCreateRecurringPlan();
  const [now] = useState(() => Date.now());
  if (!b.canMakeRecurring || !b.scheduledStart) return null;
  const next = occurrencesBetween(
    { frequency, anchor: new Date(b.scheduledStart) },
    new Date(now + MIN_LEAD_TIME_MS),
    new Date(now + 400 * 86_400_000),
    3,
  );
  const name = b.professional.displayName.split(' ')[0] ?? 'o profissional';
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name="Repeat" color={t.colors.primary} />
          <Text variant="title3">Repetir este serviço</Text>
        </View>
        <Text variant="bodySm" tone="secondary">
          Com {name}, no mesmo dia da semana e horário. Cada data vira um agendamento normal. Sem
          fidelidade: pause ou encerre quando quiser.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {RECURRING_FREQUENCIES.map((f) => (
            <Chip
              key={f}
              label={FREQUENCY_LABEL[f]}
              selected={frequency === f}
              onPress={() => setFrequency(f)}
            />
          ))}
        </View>
        {next.length > 0 ? (
          <View style={{ gap: t.space[1] }}>
            <Text variant="caption" tone="secondary">
              Próximas datas
            </Text>
            {next.map((d) => (
              <Text key={d.toISOString()} variant="bodySm">
                {formatSaoPaulo(d.toISOString())}
              </Text>
            ))}
          </View>
        ) : null}
        {create.error ? (
          <Banner
            tone="danger"
            icon="Warning"
            message={
              create.error instanceof ApiError
                ? create.error.message
                : 'Não foi possível criar o plano.'
            }
          />
        ) : null}
        <Button
          label="Criar plano"
          fullWidth
          loading={create.isPending}
          onPress={() =>
            create.mutate(
              { bookingId: b.id, frequency },
              {
                onSuccess: (p) =>
                  router.push({ pathname: '/recurring/[id]', params: { id: p.id } }),
              },
            )
          }
        />
      </View>
    </Card>
  );
}

/** Link from an occurrence back to its plan. */
export function PlanLink({ b }: { b: BookingDto }) {
  const t = useTheme();
  const r = b.recurring;
  if (!r) return null;
  return (
    <Card
      variant="flat"
      onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: r.planId } })}
      accessibilityLabel={`Parte do plano: ${r.label}. Ver plano`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
        <Icon name="Repeat" color={t.colors.primary} />
        <View style={{ flex: 1 }}>
          <Text variant="bodySmStrong">Parte do seu plano</Text>
          <Text variant="bodySm" tone="secondary">
            {r.label}
          </Text>
        </View>
        <Icon name="CaretRight" size={20} color={t.colors.textSecondary} />
      </View>
    </Card>
  );
}
