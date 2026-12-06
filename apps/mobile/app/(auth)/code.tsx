import { type AuthTokens, formatBrPhone } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApi, useAuth } from '@/features/auth/AuthProvider';
import { DEMO_OTP } from '@/demo/mockApi';
import { ApiError } from '@/lib/api-client';
import { IS_DEMO } from '@/lib/config';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, OtpInput, ScreenHeader, Text } from '@/ui';

const RESEND_SEC = 60;

export default function CodeScreen() {
  const t = useTheme();
  const api = useApi();
  const { signIn } = useAuth();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SEC);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const verify = useCallback(
    async (value: string) => {
      setBusy(true);
      setError(null);
      try {
        const tokens = await api.post<AuthTokens>('/auth/otp/verify', { phone, code: value });
        await signIn(tokens);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'AUTH_PROFILE_REQUIRED') {
          router.push({ pathname: '/profile', params: { phone, code: value } });
        } else {
          setError(e instanceof ApiError ? e.message : 'Não foi possível verificar o código.');
          setCode('');
        }
      } finally {
        setBusy(false);
      }
    },
    [api, phone, signIn],
  );

  const onChange = (v: string) => {
    setCode(v);
    if (error) setError(null);
    if (v.length === 6 && !busy) void verify(v);
  };

  const resend = async () => {
    setWait(RESEND_SEC);
    setError(null);
    try {
      await api.post('/auth/otp/request', { phone });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não conseguimos reenviar o código.');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View style={{ flex: 1, paddingHorizontal: t.size.screenGutter, gap: t.space[6] }}>
        <ScreenHeader />
        <View style={{ gap: t.space[2] }}>
          <Text variant="title1">Digite o código</Text>
          <Text tone="secondary">
            Enviamos 6 dígitos por SMS para{'\n'}
            <Text variant="bodyStrong">{phone ? formatBrPhone(phone) : ''}</Text>
          </Text>
        </View>
        {IS_DEMO ? (
          <Banner tone="info" icon="Info" message={`Demonstração: use o código ${DEMO_OTP}.`} />
        ) : null}
        <OtpInput value={code} onChange={onChange} error={!!error} />
        {error ? (
          <Text variant="bodySm" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : busy ? (
          <Text variant="bodySm" tone="secondary">
            Verificando…
          </Text>
        ) : null}
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={8}>
            <Text variant="bodySmStrong" tone="brand">
              Trocar número
            </Text>
          </Pressable>
          {wait > 0 ? (
            <Text variant="bodySm" tone="secondary" tabular>
              Reenviar em 0:{String(wait).padStart(2, '0')}
            </Text>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => void resend()} hitSlop={8}>
              <Text variant="bodySmStrong" tone="brand">
                Reenviar código
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
