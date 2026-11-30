import { EmptyState, Screen, Text } from '@/ui';

export default function ProInboxTab() {
  return (
    <Screen>
      <Text variant="title1">Mensagens</Text>
      <EmptyState
        icon="ChatCircle"
        title="Sem conversas"
        body="As conversas com clientes começam quando você envia uma proposta."
      />
    </Screen>
  );
}
