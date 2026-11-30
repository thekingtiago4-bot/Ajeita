import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useProProfile, useStartPro } from '@/features/pro/usePro';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Banner,
  BottomBar,
  Button,
  Icon,
  type IconProps,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

const perks: Array<{ icon: IconProps['name']; title: string; body: string }> = [
  {
    icon: 'MapPin',
    title: 'Clientes perto de você',
    body: 'Você define a área que atende e os horários que trabalha.',
  },
  {
    icon: 'HandCoins',
    title: 'Sem pagar para propor',
    body: 'Comissão só quando o serviço é concluído: de 12% a 18%, conforme a categoria.',
  },
  {
    icon: 'LockKey',
    title: 'Recebimento garantido',
    body: 'O cliente paga pelo app antes do serviço. Nada de calote.',
  },
];

const needs = [
  'CPF e data de nascimento',
  'Foto do RG ou da CNH',
  'Uma selfie',
  'Certidão de antecedentes (para serviços dentro de casa)',
];

export default function BecomeProIntro() {
  const t = useTheme();
  const { data: profile, isPending } = useProProfile();
  const start = useStartPro();

  useEffect(() => {
    if (profile) router.replace('/become-pro/hub');
  }, [profile]);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: t.size.screenGutter,
          gap: t.space[6],
          paddingBottom: t.space[8],
        }}
      >
        <ScreenHeader />
        <View style={{ gap: t.space[2] }}>
          <Text variant="overline" tone="brand">
            Para profissionais
          </Text>
          <Text variant="display">Trabalhe perto de casa.</Text>
          <Text tone="secondary">
            Diaristas, técnicos, piscineiros, socorristas: o Ajeita leva os pedidos até você.
          </Text>
        </View>
        {isPending ? (
          <Skeleton height={180} radius={t.radius.lg} />
        ) : (
          <View style={{ gap: t.space[5] }}>
            {perks.map((p) => (
              <View key={p.title} style={{ flexDirection: 'row', gap: t.space[4] }}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: t.radius.sm,
                    backgroundColor: t.colors.primarySubtle,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name={p.icon} color={t.colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{p.title}</Text>
                  <Text variant="bodySm" tone="secondary">
                    {p.body}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
        <View style={{ gap: t.space[3] }}>
          <Text variant="title3">O que você vai precisar</Text>
          {needs.map((n) => (
            <View key={n} style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'center' }}>
              <Icon name="Check" size={18} weight="bold" color={t.colors.primary} />
              <Text variant="bodySm" style={{ flex: 1 }}>
                {n}
              </Text>
            </View>
          ))}
        </View>
        {start.error ? (
          <Banner
            tone="danger"
            icon="Warning"
            message={
              start.error instanceof ApiError
                ? start.error.message
                : 'Não foi possível começar agora.'
            }
          />
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button
          fullWidth
          label="Começar cadastro"
          size="lg"
          icon="ArrowRight"
          iconPosition="trailing"
          loading={start.isPending}
          onPress={() =>
            start.mutate(undefined, { onSuccess: () => router.replace('/become-pro/hub') })
          }
        />
        <Text variant="caption" tone="secondary" align="center">
          Leva cerca de 10 minutos. Você pode parar e continuar depois.
        </Text>
      </BottomBar>
    </SafeAreaView>
  );
}
