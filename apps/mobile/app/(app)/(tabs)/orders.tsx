import { router } from 'expo-router';
import { Screen, EmptyState, Text } from '@/ui';

export default function OrdersTab() {
  return (
    <Screen>
      <Text variant="title1">Pedidos</Text>
      <EmptyState
        icon="ClipboardText"
        title="Nenhum pedido ainda"
        body="Quando você pedir um orçamento ou contratar alguém, acompanhe tudo por aqui."
        actionLabel="Explorar serviços"
        onAction={() => router.push('/services')}
      />
    </Screen>
  );
}
