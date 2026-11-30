import {
  calculatePrice,
  centsFromDigits,
  DEFAULT_FEE_POLICY,
  findCategory,
  formatBRL,
  formatCentsInput,
} from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { StepScreen } from '@/features/pro/StepScreen';
import { useCreatePackage, useProProfile } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Chip, Text, TextField } from '@/ui';

const DURATIONS: Array<[number, string]> = [
  [60, '1h'],
  [120, '2h'],
  [180, '3h'],
  [240, '4h'],
  [360, '6h'],
  [480, '8h'],
];

export default function NewPackageScreen() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const create = useCreatePackage();
  const [category, setCategory] = useState(profile?.categories[0]?.slug ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cents, setCents] = useState(0);
  const [duration, setDuration] = useState(120);
  const commissionBps = findCategory(category)?.commissionBps ?? DEFAULT_FEE_POLICY.commissionBps;
  const net =
    cents > 0
      ? calculatePrice(cents, { ...DEFAULT_FEE_POLICY, commissionBps }).professionalNetCents
      : 0;
  const canSave = !!category && title.trim().length >= 3 && cents >= 1000;

  return (
    <StepScreen
      step="Novo pacote"
      title="Monte um serviço com preço fechado"
      saveLabel="Publicar pacote"
      canSave={canSave}
      saving={create.isPending}
      error={create.error}
      onSave={() =>
        create.mutate(
          {
            categorySlug: category,
            title: title.trim(),
            description: description.trim() || undefined,
            priceCents: cents,
            durationMin: duration,
          },
          { onSuccess: () => router.back() },
        )
      }
    >
      <View style={{ gap: t.space[2] }}>
        <Text variant="bodySmStrong">Serviço</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {profile?.categories.map((c) => (
            <Chip
              key={c.slug}
              label={c.name}
              selected={category === c.slug}
              onPress={() => setCategory(c.slug)}
            />
          ))}
        </View>
      </View>
      <TextField
        label="Nome do pacote"
        value={title}
        onChangeText={setTitle}
        placeholder="Ex.: Faxina completa — até 2 quartos"
        maxLength={80}
      />
      <TextField
        label="O que está incluso (opcional)"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={400}
        style={{ minHeight: 80, textAlignVertical: 'top' }}
      />
      <TextField
        label="Preço para o cliente"
        value={cents ? formatCentsInput(cents) : ''}
        onChangeText={(v) => setCents(centsFromDigits(v))}
        keyboardType="number-pad"
        placeholder="R$ 0,00"
        error={cents > 0 && cents < 1000 ? 'Preço mínimo de R$ 10.' : null}
      />
      {cents >= 1000 ? (
        <Banner
          tone="brand"
          icon="HandCoins"
          message={`Você recebe ${formatBRL(net)} por serviço concluído (comissão de ${commissionBps / 100}% já descontada).`}
        />
      ) : null}
      <View style={{ gap: t.space[2] }}>
        <Text variant="bodySmStrong">Duração aproximada</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {DURATIONS.map(([min, label]) => (
            <Chip
              key={min}
              label={label}
              selected={duration === min}
              onPress={() => setDuration(min)}
            />
          ))}
        </View>
      </View>
    </StepScreen>
  );
}
