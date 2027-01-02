import { useTheme } from '@/theme/ThemeProvider';
import { BRAND_LABEL } from '@/features/wallet/labels';
import { Banner, Checkbox, Chip, Text, TextField } from '@/ui';
import { View } from 'react-native';
import { type PaymentInputState, SANDBOX_PAYMENTS } from './usePaymentInput';

/** Pix or card. Card fields are tokenized on the device; the number is never sent to Ajeita. */
export function PaymentPicker({ state }: { state: PaymentInputState }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space[3] }}>
      <Text variant="title3">Forma de pagamento</Text>
      <View style={{ flexDirection: 'row', gap: t.space[2] }}>
        <Chip
          label="Pix"
          selected={state.method === 'PIX'}
          onPress={() => state.setMethod('PIX')}
        />
        <Chip
          label="Cartão de crédito"
          selected={state.method === 'CARD'}
          onPress={() => state.setMethod('CARD')}
        />
      </View>
      {state.method === 'PIX' ? (
        <Text variant="bodySm" tone="secondary">
          Geramos um código Pix copia e cola. Ele vale por 30 minutos e a confirmação chega sozinha.
        </Text>
      ) : (
        <View style={{ gap: t.space[3] }}>
          {state.cards.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
              {state.cards.map((c) => (
                <Chip
                  key={c.id}
                  label={`${BRAND_LABEL[c.brand]} •••• ${c.last4}`}
                  selected={state.savedCardId === c.id}
                  onPress={() => state.pickCard(c.id)}
                />
              ))}
              <Chip
                label="Novo cartão"
                selected={state.savedCardId === null}
                onPress={() => state.pickCard(null)}
              />
            </View>
          ) : null}
          {state.savedCardId ? null : (
            <View style={{ gap: t.space[3] }}>
              <TextField
                label="Número do cartão"
                value={state.number}
                onChangeText={state.setNumber}
                keyboardType="number-pad"
                autoComplete="cc-number"
                textContentType="creditCardNumber"
                placeholder="0000 0000 0000 0000"
                maxLength={23}
              />
              <View style={{ flexDirection: 'row', gap: t.space[3] }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="Validade"
                    value={state.expiry}
                    onChangeText={state.setExpiry}
                    keyboardType="number-pad"
                    autoComplete="cc-exp"
                    placeholder="MM/AA"
                    maxLength={5}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="Código de segurança"
                    value={state.cvc}
                    onChangeText={state.setCvc}
                    keyboardType="number-pad"
                    autoComplete="cc-csc"
                    secureTextEntry
                    placeholder="CVV"
                    maxLength={4}
                  />
                </View>
              </View>
              <Checkbox
                checked={state.saveCard}
                onChange={state.setSaveCard}
                accessibilityLabel="Salvar este cartão para as próximas vezes"
              >
                <Text variant="bodySm">Salvar este cartão para as próximas vezes</Text>
              </Checkbox>
            </View>
          )}
          {state.cardError ? (
            <Banner tone="danger" icon="Warning" message={state.cardError} />
          ) : null}
          <Text variant="caption" tone="secondary">
            Os dados do cartão vão direto para o meio de pagamento certificado. O Ajeita guarda só a
            bandeira e os 4 últimos números.
          </Text>
        </View>
      )}
      {SANDBOX_PAYMENTS ? (
        <Banner
          tone="info"
          icon="Info"
          message={
            state.method === 'CARD'
              ? 'Ambiente de testes: nenhuma cobrança é feita. Use o cartão 4242 4242 4242 4242, validade futura e qualquer CVV (4000 0000 0000 0002 simula recusa).'
              : 'Ambiente de testes: nenhuma cobrança é feita. O código não paga nada de verdade.'
          }
        />
      ) : null}
    </View>
  );
}
