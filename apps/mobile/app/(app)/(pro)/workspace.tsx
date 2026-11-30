import { router } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { useMode } from '@/features/mode/ModeProvider';
import { summarizeAvailability } from '@/features/pro/availabilitySummary';
import { useAvailability, usePackages, useProProfile } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar, Badge, Button, Card, ListItem, Screen, Text } from '@/ui';

export default function WorkspaceTab() {
  const t = useTheme();
  const { me } = useAuth();
  const { setMode } = useMode();
  const { data: profile } = useProProfile();
  const { data: slots } = useAvailability();
  const { data: packages } = usePackages();
  const name = profile?.displayName ?? me?.name ?? 'Profissional';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[4] }}>
        <Avatar name={name} size="lg" verified={profile?.status === 'APPROVED'} />
        <View style={{ flex: 1, gap: t.space[1] }}>
          <Text variant="title2">{name}</Text>
          {profile?.status === 'APPROVED' ? (
            <Badge label="Identidade verificada" tone="brand" icon="ShieldCheck" />
          ) : null}
        </View>
      </View>

      {profile ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {profile.categories.map((c) => (
            <Badge key={c.slug} label={c.name} />
          ))}
        </View>
      ) : null}

      <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
        <ListItem
          icon="Clock"
          title="Horários"
          subtitle={summarizeAvailability(slots ?? [])}
          onPress={() => router.push('/work/availability')}
        />
        <ListItem
          icon="Package"
          title="Pacotes com preço fechado"
          subtitle={
            packages?.length
              ? `${packages.length} pacote${packages.length > 1 ? 's' : ''}`
              : 'Nenhum pacote ainda'
          }
          onPress={() => router.push('/work/packages')}
        />
        <ListItem
          icon="MapPin"
          title="Área de atendimento"
          subtitle={profile ? `Até ${profile.serviceRadiusKm} km` : ''}
          onPress={() => router.push('/become-pro/area')}
        />
        <ListItem
          icon="FileText"
          title="Cadastro"
          subtitle="Dados e documentos"
          onPress={() => router.push('/become-pro/hub')}
        />
      </Card>

      <Button
        label="Voltar ao modo cliente"
        variant="secondary"
        icon="House"
        fullWidth
        onPress={() => {
          setMode('client');
          router.replace('/');
        }}
      />
    </Screen>
  );
}
