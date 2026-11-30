import { type MeDto } from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { BottomBar, Button, ScreenHeader, TextField } from '@/ui';

export default function EditAccountScreen() {
  const t = useTheme();
  const { me, api, refreshMe } = useAuth();
  const [name, setName] = useState(me?.name ?? '');
  const [email, setEmail] = useState(me?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.patch<MeDto>('/me', { name: name.trim(), email: email.trim() || null });
      await refreshMe();
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: t.size.screenGutter, gap: t.space[5] }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader title="Dados pessoais" />
        <TextField
          label="Nome"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          maxLength={80}
        />
        <TextField
          label="E-mail (opcional)"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          hint="Usamos para enviar recibos."
          error={error}
        />
        <View />
      </ScrollView>
      <BottomBar>
        <Button
          label="Salvar"
          size="lg"
          fullWidth
          loading={saving}
          disabled={name.trim().length < 2}
          onPress={() => void save()}
        />
      </BottomBar>
    </SafeAreaView>
  );
}
