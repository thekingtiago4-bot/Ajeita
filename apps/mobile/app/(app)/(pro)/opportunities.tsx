import { useProProfile } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, EmptyState, Screen, Text } from '@/ui';

export default function OpportunitiesTab() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const services = profile?.categories.map((c) => c.name).join(', ');
  return (
    <Screen>
      <Text variant="title1">Oportunidades</Text>
      {profile ? (
        <Banner
          tone="brand"
          icon="MapPin"
          message={`Você recebe pedidos de ${services ?? 'seus serviços'} em até ${profile.serviceRadiusKm} km do seu ponto de partida.`}
        />
      ) : null}
      <EmptyState
        icon="Lightning"
        title="Nenhum pedido na sua área agora"
        body="Pedidos de orçamento e chamados urgentes aparecem aqui assim que forem feitos. Mantenha seus horários atualizados."
      />
      <Text variant="caption" tone="secondary" align="center" style={{ marginTop: -t.space[4] }}>
        Envio de propostas chega na próxima atualização.
      </Text>
    </Screen>
  );
}
