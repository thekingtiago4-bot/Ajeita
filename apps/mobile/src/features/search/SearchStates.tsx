import { router } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, EmptyState, Skeleton } from '@/ui';

export function NeedsAddress() {
  return (
    <EmptyState
      icon="MapPin"
      title="Onde é o serviço?"
      body="Adicione um endereço para ver profissionais que atendem perto de você."
      actionLabel="Adicionar endereço"
      onAction={() => router.push('/addresses/new')}
    />
  );
}

export function ApproximateNotice() {
  return (
    <Banner
      tone="info"
      icon="Info"
      message="Distâncias aproximadas: seu endereço está pelo centro da cidade. Use sua localização no cadastro do endereço para mais precisão."
    />
  );
}

export function CardsSkeleton({ count = 3 }: { count?: number }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space[3] }}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={104} radius={t.radius.lg} />
      ))}
    </View>
  );
}
