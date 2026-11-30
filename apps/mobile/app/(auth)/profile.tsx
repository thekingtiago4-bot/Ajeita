import { type AuthTokens } from '@ajeita/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApi, useAuth } from '@/features/auth/AuthProvider';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, Checkbox, ScreenHeader, Text, TextField } from '@/ui';

export default function ProfileScreen() {
  const t = useTheme();
  const api = useApi();
  const { signIn } = useAuth();
  const { phone, code } = useLocalSearchParams<{ phone: string; code: string }>();
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const valid = name.trim().length >= 2 && accepted;

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const tokens = await api.post<AuthTokens>('/auth/otp/verify', {
        phone,
        code,
        name: name.trim(),
        acceptTerms: true,
      });
      await signIn(tokens);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível criar sua conta.');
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
            <Text variant="title1">Como podemos te chamar?</Text>
            <Text tone="secondary">É assim que os profissionais vão ver você.</Text>
          </View>
          <TextField
            label="Nome"
            value={name}
            onChangeText={setName}
            placeholder="Seu nome"
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            autoFocus
            maxLength={80}
          />
          <Checkbox
            checked={accepted}
            onChange={setAccepted}
            accessibilityLabel="Aceito os Termos de Uso e a Política de Privacidade"
          >
            <Text variant="bodySm">
              Li e aceito os{' '}
              <Text variant="bodySmStrong" tone="brand">
                Termos de Uso
              </Text>{' '}
              e a{' '}
              <Text variant="bodySmStrong" tone="brand">
                Política de Privacidade
              </Text>
              .
            </Text>
          </Checkbox>
          {error ? (
            <Text variant="bodySm" tone="danger">
              {error}
            </Text>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: t.size.screenGutter, paddingBottom: t.space[6] }}>
          <Button
            label="Criar conta"
            size="lg"
            fullWidth
            loading={loading}
            disabled={!valid}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
