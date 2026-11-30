import { Screen, EmptyState, Text } from '@/ui';

export default function MessagesTab() {
  return (
    <Screen>
      <Text variant="title1">Mensagens</Text>
      <EmptyState
        icon="ChatCircle"
        title="Sem conversas"
        body="As conversas com profissionais aparecem aqui assim que você pedir um orçamento."
      />
    </Screen>
  );
}
