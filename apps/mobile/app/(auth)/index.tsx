import { router } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, Icon, type IconProps, Text, Wordmark } from '@/ui';

const points: Array<{ icon: IconProps['name']; title: string; body: string }> = [
  {
    icon: 'SealCheck',
    title: 'Profissionais verificados',
    body: 'Documento, selfie e avaliação de quem já contratou.',
  },
  {
    icon: 'LockKey',
    title: 'Pagamento protegido',
    body: 'O valor só é liberado quando você confirma o serviço.',
  },
  {
    icon: 'Lightning',
    title: 'Socorro na hora',
    body: 'Guincho, borracheiro e chaveiro perto de você.',
  },
];

export default function Welcome() {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View
        style={{
          flex: 1,
          paddingHorizontal: t.size.screenGutter,
          paddingTop: t.space[8],
          gap: t.space[8],
        }}
      >
        <Wordmark size={34} />
        <View style={{ gap: t.space[3] }}>
          <Text variant="display">
            Gente boa de serviço,{'\n'}
            <Text variant="display" tone="brand">
              perto de você.
            </Text>
          </Text>
          <Text tone="secondary">
            Da faxina ao guincho: profissionais avaliados, preço combinado antes e pagamento
            protegido.
          </Text>
        </View>
        <View style={{ gap: t.space[5] }}>
          {points.map((p) => (
            <View
              key={p.title}
              style={{ flexDirection: 'row', gap: t.space[4], alignItems: 'flex-start' }}
            >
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
      </View>
      <View
        style={{
          paddingHorizontal: t.size.screenGutter,
          paddingBottom: t.space[6],
          gap: t.space[3],
        }}
      >
        <Button
          label="Entrar com celular"
          size="lg"
          fullWidth
          icon="ArrowRight"
          iconPosition="trailing"
          onPress={() => router.push('/phone')}
        />
        <Text variant="caption" tone="secondary" align="center">
          Ao continuar, você concorda com os Termos de Uso e a Política de Privacidade.
        </Text>
      </View>
    </SafeAreaView>
  );
}
