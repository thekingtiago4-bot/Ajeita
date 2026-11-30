import { router } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { summarizeAvailability } from '@/features/pro/availabilitySummary';
import { useAvailability } from '@/features/pro/usePro';
import { Card, EmptyState, ListItem, Screen, Skeleton, Text } from '@/ui';

export default function AgendaTab() {
  const { me } = useAuth();
  const { data: slots, isPending } = useAvailability();
  return (
    <Screen>
      <Text variant="title1">Olá, {me?.name?.split(' ')[0] ?? 'profissional'}</Text>
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        {isPending ? (
          <Skeleton height={56} />
        ) : (
          <ListItem
            icon="Clock"
            title="Seus horários"
            subtitle={summarizeAvailability(slots ?? [])}
            onPress={() => router.push('/work/availability')}
          />
        )}
      </Card>
      <EmptyState
        icon="CalendarBlank"
        title="Nenhum serviço agendado"
        body="Quando um cliente aceitar sua proposta ou contratar um pacote, o serviço aparece aqui com data, endereço e valor."
      />
    </Screen>
  );
}
