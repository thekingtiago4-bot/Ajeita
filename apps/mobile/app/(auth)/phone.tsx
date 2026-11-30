import { formatBrPhoneInput, normalizeBrMobile } from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApi } from '@/features/auth/AuthProvider';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, ScreenHeader, Text, TextField } from '@/ui';

export default function PhoneScreen() {
  const t = useTheme();
  const api = useApi();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const e164 = normalizeBrMobile(phone);

  const submit = async () => {
    if (!e164) return setError('Informe um celular válido com DDD.');
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/otp/request', { phone: e164 });
      router.push({ pathname: '/code', params: { phone: e164 } });
    } catch (e) {
      // Cooldown means a code was just sent: continue to the code screen.
      if (e instanceof ApiError && e.code === 'AUTH_OTP_COOLDOWN') {
        router.push({ pathname: '/code', params: { phone: e164 } });
      } else {
        setError(
          e instanceof ApiError ? e.message : 'Não conseguimos enviar o código. Tente de novo.',
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ flex: 1, paddingHorizontal: t.size.screenGutter, gap: t.space[6] }}>
          <ScreenHeader />
          <View style={{ gap: t.space[2] }}>
            <Text variant="title1">Qual é o seu celular?</Text>
            <Text tone="secondary">Vamos enviar um código por SMS para confirmar que é você.</Text>
          </View>
          <TextField
            label="Celular com DDD"
            prefix="+55"
            value={phone}
            onChangeText={(v) => {
              setPhone(formatBrPhoneInput(v));
              if (error) setError(null);
            }}
            placeholder="(11) 98765-4321"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            autoFocus
            returnKeyType="send"
            onSubmitEditing={() => void submit()}
            error={error}
          />
        </View>
        <View style={{ paddingHorizontal: t.size.screenGutter, paddingBottom: t.space[6] }}>
          <Button
            label="Enviar código"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!e164}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
