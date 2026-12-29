import { CARD_BRAND_LABEL, formatBRL, formatSaoPaulo, type PaymentDto } from '@ajeita/shared';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, Card, Icon, Text } from '@/ui';

const STATUS: Record<
  PaymentDto['status'],
  { label: string; tone: 'success' | 'neutral' | 'warning' | 'info' }
> = {
  CAPTURED: { label: 'Pago · retido até a conclusão', tone: 'success' },
  PARTIALLY_REFUNDED: { label: 'Reembolso parcial', tone: 'info' },
  REFUNDED: { label: 'Reembolsado', tone: 'neutral' },
  PENDING: { label: 'Aguardando', tone: 'warning' },
  FAILED: { label: 'Recusado', tone: 'neutral' },
  EXPIRED: { label: 'Vencido', tone: 'neutral' },
};

/** Client receipts: what was paid, how, and what came back. */
export function Receipts({ payments, released }: { payments: PaymentDto[]; released: boolean }) {
  const t = useTheme();
  if (payments.length === 0) return null;
  return (
    <Card variant="flat">
      <View style={{ gap: t.space[3] }}>
        <Text variant="title3">Pagamentos</Text>
        {payments.map((p) => {
          const how = p.card
            ? `${CARD_BRAND_LABEL[p.card.brand]} •••• ${p.card.last4}`
            : p.method === 'PIX'
              ? 'Pix'
              : 'Cartão';
          const s =
            p.status === 'CAPTURED' && released
              ? { label: 'Pago ao profissional', tone: 'success' as const }
              : STATUS[p.status];
          return (
            <View
              key={p.id}
              style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'flex-start' }}
              accessible
              accessibilityLabel={`${how}, ${formatBRL(p.amountCents)}, ${s.label}`}
            >
              <Icon
                name={p.method === 'PIX' ? 'QrCode' : 'CreditCard'}
                size={22}
                color={t.colors.textSecondary}
              />
              <View style={{ flex: 1, gap: t.space[1] }}>
                <Text variant="bodyStrong">
                  {how} · {formatBRL(p.amountCents)}
                </Text>
                <Text variant="caption" tone="secondary">
                  {formatSaoPaulo(p.createdAt)}
                  {p.refundedCents > 0 ? ` · ${formatBRL(p.refundedCents)} devolvidos` : ''}
                </Text>
                <View style={{ flexDirection: 'row' }}>
                  <Badge label={s.label} tone={s.tone} />
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}
