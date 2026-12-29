import { formatBRL, type PaymentDto } from '@ajeita/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { useApi } from '@/features/auth/AuthProvider';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Card, Icon, Text } from '@/ui';

/** Open Pix charge: copy-and-paste code, deadline, and (sandbox) a button that "pays" it. */
export function PixPending({
  payment,
  bookingId,
  onChangeMethod,
}: {
  payment: PaymentDto;
  bookingId: string;
  onChangeMethod?: () => void;
}) {
  const t = useTheme();
  const api = useApi();
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const simulate = useMutation({
    mutationFn: () => api.post<{ ok: true }>(`/sandbox/payments/${payment.id}/pay-pix`),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['booking', bookingId] });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
  if (!payment.pix) return null;
  const code = payment.pix.copyPaste;
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name="QrCode" size={24} color={t.colors.primary} />
          <Text variant="title3">Pague {formatBRL(payment.amountCents)} com Pix</Text>
        </View>
        <Text variant="bodySm" tone="secondary">
          Copie o código, abra o app do seu banco e escolha Pix copia e cola. A confirmação aparece
          aqui sozinha.
        </Text>
        <View
          style={{
            backgroundColor: t.colors.surfaceMuted,
            borderRadius: t.radius.md,
            padding: t.space[3],
          }}
        >
          <Text variant="caption" selectable numberOfLines={3} accessibilityLabel="Código Pix">
            {code}
          </Text>
        </View>
        <Button
          label={copied ? 'Código copiado' : 'Copiar código Pix'}
          icon="Copy"
          variant="secondary"
          onPress={() => {
            void Clipboard.setStringAsync(code).then(() => setCopied(true));
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name="Clock" size={18} color={t.colors.textSecondary} />
          <Text variant="bodySm" tone="secondary">
            Vale até{' '}
            {new Date(payment.pix.expiresAt).toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'America/Sao_Paulo',
            })}{' '}
            · aguardando pagamento
          </Text>
        </View>
        {payment.sandbox ? (
          <>
            <Banner
              tone="info"
              icon="Info"
              message="Ambiente de testes: não pague este código no banco. Use o botão abaixo para simular o pagamento."
            />
            <Button
              label="Simular pagamento do Pix"
              loading={simulate.isPending}
              onPress={() => simulate.mutate()}
            />
          </>
        ) : null}
        {simulate.error ? (
          <Banner
            tone="danger"
            icon="Warning"
            message={
              simulate.error instanceof ApiError
                ? simulate.error.message
                : 'Não foi possível simular agora.'
            }
          />
        ) : null}
        {onChangeMethod ? (
          <Button label="Pagar de outro jeito" variant="ghost" onPress={onChangeMethod} />
        ) : null}
      </View>
    </Card>
  );
}
