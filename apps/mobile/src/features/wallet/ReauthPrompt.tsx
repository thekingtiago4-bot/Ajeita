import { useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Card, OtpInput, Text } from '@/ui';
import { type ReauthState } from './useWallet';

/** Inline step-up: "confirme com o código que enviamos por SMS". */
export function ReauthPrompt({ state }: { state: ReauthState }) {
  const t = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!state.pending) return null;
  const submit = async (c: string) => {
    setBusy(true);
    const ok = await state.verify(c);
    setBusy(false);
    if (ok) setCode('');
  };
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <Text variant="title3">Confirme que é você</Text>
        <Text variant="bodySm" tone="secondary">
          Por segurança, enviamos um código por SMS para o seu celular. Ele vale por 5 minutos.
        </Text>
        <OtpInput
          value={code}
          error={!!state.error}
          onChange={(v) => {
            setCode(v);
            if (v.length === 6) void submit(v);
          }}
        />
        {state.error ? <Banner tone="danger" icon="Warning" message={state.error} /> : null}
        <Button
          label="Confirmar"
          loading={busy}
          disabled={code.length !== 6}
          onPress={() => void submit(code)}
        />
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Reenviar código"
              variant="ghost"
              loading={state.sending}
              onPress={() => void state.resend()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Cancelar" variant="ghost" onPress={state.cancel} />
          </View>
        </View>
      </View>
    </Card>
  );
}
