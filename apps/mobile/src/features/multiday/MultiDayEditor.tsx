import {
  centsFromDigits,
  formatBRL,
  formatCentsInput,
  MAX_STAGES,
  MAX_WORK_DAYS,
  planStages,
  type StageInput,
} from '@ajeita/shared';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, Card, Chip, Icon, Text, TextField } from '@/ui';

export interface StageDraft {
  key: number;
  title: string;
  cents: number;
  days: number;
}

export interface MultiDayDraft {
  multi: boolean;
  workDays: number;
  useStages: boolean;
  stages: StageDraft[];
}

export const EMPTY_MULTIDAY: MultiDayDraft = {
  multi: false,
  workDays: 2,
  useStages: false,
  stages: [
    { key: 1, title: '', cents: 0, days: 1 },
    { key: 2, title: '', cents: 0, days: 1 },
  ],
};

/** Total and payload of the draft, validated by the same rule as the API (PRODUCT §13). */
export function resolveMultiDay(
  d: MultiDayDraft,
  typedCents: number,
): {
  cents: number;
  payload: { workDays: number; stages?: StageInput[] } | undefined;
  error: string | null;
} {
  if (!d.multi) return { cents: typedCents, payload: undefined, error: null };
  if (!d.useStages) return { cents: typedCents, payload: { workDays: d.workDays }, error: null };
  const stages = d.stages.map((s) => ({
    title: s.title.trim(),
    priceCents: s.cents,
    days: s.days,
  }));
  const cents = stages.reduce((a, s) => a + s.priceCents, 0);
  const workDays = stages.reduce((a, s) => a + s.days, 0);
  if (stages.some((s) => s.title.length < 2 || s.priceCents < 1000))
    return { cents, payload: undefined, error: 'Dê nome e valor (mínimo R$ 10) a cada etapa.' };
  const r = planStages(cents, { workDays, stages });
  return r.ok
    ? { cents, payload: { workDays, stages }, error: null }
    : { cents, payload: undefined, error: r.message };
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const t = useTheme();
  const btn = (icon: 'Minus' | 'Plus', next: number, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={next < min || next > max}
      onPress={() => onChange(next)}
      style={{
        width: t.size.touchTarget,
        height: t.size.touchTarget,
        borderRadius: t.radius.pill,
        borderWidth: 1,
        borderColor: t.colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: next < min || next > max ? 0.4 : 1,
      }}
    >
      <Icon name={icon} size={20} color={t.colors.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
      <Text style={{ flex: 1 }}>{label}</Text>
      {btn('Minus', value - 1, `Menos ${label.toLowerCase()}`)}
      <Text variant="bodyStrong" tabular style={{ minWidth: 28, textAlign: 'center' }}>
        {value}
      </Text>
      {btn('Plus', value + 1, `Mais ${label.toLowerCase()}`)}
    </View>
  );
}

/** "Prazo" section of the proposal form: one day, or several days with optional stages. */
export function MultiDayEditor({
  value,
  onChange,
}: {
  value: MultiDayDraft;
  onChange: (d: MultiDayDraft) => void;
}) {
  const t = useTheme();
  const [nextKey, setNextKey] = useState(3);
  const set = (patch: Partial<MultiDayDraft>) => onChange({ ...value, ...patch });
  const setStage = (key: number, patch: Partial<StageDraft>) =>
    set({ stages: value.stages.map((s) => (s.key === key ? { ...s, ...patch } : s)) });
  return (
    <View style={{ gap: t.space[3] }}>
      <Text variant="bodySmStrong">Prazo</Text>
      <View style={{ flexDirection: 'row', gap: t.space[2] }}>
        <Chip label="Um dia" selected={!value.multi} onPress={() => set({ multi: false })} />
        <Chip label="Vários dias" selected={value.multi} onPress={() => set({ multi: true })} />
      </View>
      {value.multi ? (
        <>
          {!value.useStages ? (
            <Stepper
              label="Dias de trabalho"
              value={value.workDays}
              min={2}
              max={MAX_WORK_DAYS}
              onChange={(workDays) => set({ workDays })}
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: t.space[2], flexWrap: 'wrap' }}>
            <Chip
              label="Pagamento único"
              selected={!value.useStages}
              onPress={() => set({ useStages: false })}
            />
            <Chip
              label="Dividir em etapas"
              selected={value.useStages}
              onPress={() => set({ useStages: true })}
            />
          </View>
          <Text variant="bodySm" tone="secondary">
            {value.useStages
              ? 'O cliente paga cada etapa antes de ela começar. O valor fica retido e é liberado quando ele confirma a etapa (ou 48 h depois, sem contestação). Para sinal de material, crie uma primeira etapa “Material”.'
              : 'O cliente paga tudo antes de começar; o valor é liberado quando ele confirmar o serviço.'}
          </Text>
          {value.useStages
            ? value.stages.map((s, i) => (
                <Card key={s.key} variant="flat">
                  <View style={{ gap: t.space[3] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text variant="bodySmStrong" style={{ flex: 1 }}>
                        Etapa {i + 1}
                      </Text>
                      {value.stages.length > 2 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remover etapa ${i + 1}`}
                          onPress={() =>
                            set({ stages: value.stages.filter((x) => x.key !== s.key) })
                          }
                          style={{
                            minWidth: t.size.touchTarget,
                            minHeight: t.size.touchTarget,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="Trash" size={20} color={t.colors.textSecondary} />
                        </Pressable>
                      ) : null}
                    </View>
                    <TextField
                      label={`Nome da etapa ${i + 1}`}
                      value={s.title}
                      onChangeText={(title) => setStage(s.key, { title })}
                      maxLength={60}
                      placeholder={i === 0 ? 'Ex.: Preparação e massa' : 'Ex.: Pintura'}
                    />
                    <TextField
                      label={`Valor da etapa ${i + 1}`}
                      value={s.cents ? formatCentsInput(s.cents) : ''}
                      onChangeText={(v) => setStage(s.key, { cents: centsFromDigits(v) })}
                      keyboardType="number-pad"
                      placeholder="R$ 0,00"
                    />
                    <Stepper
                      label={`Dias da etapa ${i + 1}`}
                      value={s.days}
                      min={1}
                      max={MAX_WORK_DAYS}
                      onChange={(days) => setStage(s.key, { days })}
                    />
                  </View>
                </Card>
              ))
            : null}
          {value.useStages && value.stages.length < MAX_STAGES ? (
            <Button
              label="Adicionar etapa"
              icon="Plus"
              variant="secondary"
              onPress={() => {
                set({ stages: [...value.stages, { key: nextKey, title: '', cents: 0, days: 1 }] });
                setNextKey(nextKey + 1);
              }}
            />
          ) : null}
          {value.useStages ? (
            <Text variant="bodySm" tone="secondary">
              Total: {formatBRL(value.stages.reduce((a, s) => a + s.cents, 0))} ·{' '}
              {value.stages.reduce((a, s) => a + s.days, 0)} dias
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
