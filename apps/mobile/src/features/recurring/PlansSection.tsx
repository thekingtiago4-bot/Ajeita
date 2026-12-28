import { formatBRL, formatSaoPaulo } from '@ajeita/shared';
import { router } from 'expo-router';
import { View } from 'react-native';
import { OrderCard } from '@/features/orders/OrderCard';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';
import { planStatusLabel } from './labels';
import { useRecurringPlans } from './useRecurring';

/** "Seus planos" (client) / "Clientes fixos" (professional). Hidden while empty or loading. */
export function PlansSection({ as }: { as: 'client' | 'pro' }) {
  const t = useTheme();
  const { data } = useRecurringPlans(as);
  const plans = (data ?? []).filter((p) => p.status !== 'CANCELLED');
  if (plans.length === 0) return null;
  return (
    <View style={{ gap: t.space[3] }}>
      <Text variant="title3">{as === 'client' ? 'Seus planos' : 'Clientes fixos'}</Text>
      {plans.map((p) => {
        const next = p.upcoming.find((o) => o.state === 'BOOKED' || o.state === 'PLANNED');
        return (
          <OrderCard
            key={p.id}
            icon="Repeat"
            title={p.title}
            subtitle={`${as === 'client' ? p.professional.displayName : p.client.firstName} · ${p.label}${next ? `\nPróxima: ${formatSaoPaulo(next.start)}` : ''}`}
            badge={planStatusLabel(p.status)}
            right={formatBRL(as === 'client' ? p.price.totalCents : p.price.serviceCents)}
            onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: p.id } })}
          />
        );
      })}
    </View>
  );
}
