import { formatBRL } from '@ajeita/shared';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Card, Screen, Text } from '@/ui';

function Amount({ label, cents, hint }: { label: string; cents: number; hint: string }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1 }}>
      <View style={{ gap: t.space[1] }}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <Text variant="title1" tabular>
          {formatBRL(cents)}
        </Text>
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      </View>
    </Card>
  );
}

export default function EarningsTab() {
  const t = useTheme();
  return (
    <Screen>
      <Text variant="title1">Ganhos</Text>
      <View style={{ flexDirection: 'row', gap: t.space[3] }}>
        <Amount label="A liberar" cents={0} hint="Serviços aguardando confirmação" />
        <Amount label="Disponível" cents={0} hint="Pronto para repasse" />
      </View>
      <Banner
        tone="brand"
        icon="HandCoins"
        message="O cliente paga pelo app antes do serviço. Depois da confirmação (ou 48 h sem contestação), o valor líquido cai na sua conta em até 2 dias úteis."
      />
      <Text variant="bodySm" tone="secondary">
        A comissão do Ajeita só é cobrada em serviços concluídos — você vê o valor líquido antes de
        enviar cada proposta.
      </Text>
    </Screen>
  );
}
