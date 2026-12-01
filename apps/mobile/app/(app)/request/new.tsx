import { formatAddressLine, saoPauloParts, saoPauloToUtc } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useDefaultAddress } from '@/features/addresses/useAddresses';
import { useCategories } from '@/features/catalog/useCategories';
import { useCreateRequest } from '@/features/orders/useOrders';
import { StepScreen } from '@/features/pro/StepScreen';
import { useTheme } from '@/theme/ThemeProvider';
import { EmptyState, Icon, ScreenHeader, Text, TextField } from '@/ui';
import { SafeAreaView } from 'react-native-safe-area-context';

const DAY = 86_400_000;
type When = 'soon' | 'week' | 'two-weeks';
const WHEN: Array<[When, string, string]> = [
  ['soon', 'O quanto antes', 'Nas próximas 48 horas'],
  ['week', 'Nesta semana', 'Nos próximos 7 dias'],
  ['two-weeks', 'Sem pressa', 'Nas próximas 2 semanas'],
];

function windowFor(when: When, now = new Date()) {
  // Start at 8h local tomorrow at the earliest (never in the past), end per option.
  const tomorrow = saoPauloParts(new Date(now.getTime() + DAY)).date;
  const start =
    when === 'soon' ? new Date(now.getTime() + 3 * 3_600_000) : saoPauloToUtc(tomorrow, 8 * 60);
  const days = when === 'soon' ? 2 : when === 'week' ? 7 : 14;
  return { start, end: new Date(now.getTime() + days * DAY) };
}

export default function NewRequestScreen() {
  const t = useTheme();
  const { category: slug } = useLocalSearchParams<{ category: string }>();
  const { data: categories = [] } = useCategories();
  const category = categories.find((c) => c.slug === slug);
  const address = useDefaultAddress();
  const create = useCreateRequest();
  const [title, setTitle] = useState(category?.name ?? '');
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState<When>('week');

  if (!address) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <EmptyState
          icon="MapPin"
          title="Onde é o serviço?"
          body="Adicione um endereço para pedir orçamentos."
          actionLabel="Adicionar endereço"
          onAction={() => router.push('/addresses/new')}
        />
      </SafeAreaView>
    );
  }

  const canSave = !!category && title.trim().length >= 3 && description.trim().length >= 10;
  const submit = () => {
    if (!category) return;
    const w = windowFor(when);
    create.mutate(
      {
        categorySlug: category.slug,
        title: title.trim(),
        description: description.trim(),
        addressId: address.id,
        preferredStart: w.start.toISOString(),
        preferredEnd: w.end.toISOString(),
      },
      { onSuccess: (r) => router.replace({ pathname: '/request/[id]', params: { id: r.id } }) },
    );
  };

  return (
    <StepScreen
      step={category?.name ?? 'Pedido'}
      title="Peça orçamentos"
      subtitle="Profissionais da sua região respondem com preço e horário. Você compara e escolhe — sem compromisso."
      saveLabel="Enviar pedido"
      canSave={canSave}
      saving={create.isPending}
      error={create.error}
      onSave={submit}
    >
      <TextField
        label="Título"
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        placeholder="Ex.: Faxina completa"
      />
      <TextField
        label="Descreva o serviço"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={1500}
        placeholder="Tamanho do lugar, o que precisa ser feito, se tem material, animais, acesso…"
        hint="Quanto mais detalhes, mais preciso o orçamento. Não coloque telefone: o contato acontece pelo app."
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      <View style={{ gap: t.space[2] }}>
        <Text variant="bodySmStrong">Quando</Text>
        <View style={{ gap: t.space[2] }}>
          {WHEN.map(([key, label, hint]) => {
            const active = when === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setWhen(key)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: t.space[3],
                  padding: t.space[4],
                  borderRadius: t.radius.lg,
                  borderWidth: active ? 2 : 1,
                  borderColor: active ? t.colors.primary : t.colors.border,
                  backgroundColor: active ? t.colors.primarySubtle : t.colors.surface,
                }}
              >
                <Icon
                  name="CalendarBlank"
                  color={active ? t.colors.primary : t.colors.textSecondary}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{label}</Text>
                  <Text variant="bodySm" tone="secondary">
                    {hint}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ gap: t.space[2] }}>
        <Text variant="bodySmStrong">Onde</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/addresses')}
          style={{
            flexDirection: 'row',
            gap: t.space[3],
            alignItems: 'center',
            padding: t.space[4],
            borderRadius: t.radius.lg,
            borderWidth: 1,
            borderColor: t.colors.border,
            backgroundColor: t.colors.surface,
          }}
        >
          <Icon name="MapPin" weight="fill" color={t.colors.primary} />
          <Text style={{ flex: 1 }} numberOfLines={2}>
            {formatAddressLine(address)}
          </Text>
          <Text variant="bodySmStrong" tone="brand">
            Trocar
          </Text>
        </Pressable>
        <Text variant="caption" tone="secondary">
          O endereço completo só é mostrado ao profissional que você contratar.
        </Text>
      </View>
    </StepScreen>
  );
}
