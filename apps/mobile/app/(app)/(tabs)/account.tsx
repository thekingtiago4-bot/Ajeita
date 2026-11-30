import { formatBrPhone } from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAddresses } from '@/features/addresses/useAddresses';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar, Banner, Button, Card, ListItem, Screen, Text } from '@/ui';

export default function AccountTab() {
  const t = useTheme();
  const { me, signOut } = useAuth();
  const { data: addresses } = useAddresses();
  const [proInfo, setProInfo] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const name = me?.name ?? 'Você';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[4] }}>
        <Avatar name={name} size="lg" />
        <View style={{ flex: 1 }}>
          <Text variant="title2">{name}</Text>
          <Text variant="bodySm" tone="secondary">
            {me ? formatBrPhone(me.phone) : ''}
          </Text>
        </View>
      </View>

      <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
        <ListItem
          icon="User"
          title="Dados pessoais"
          subtitle="Nome e e-mail"
          onPress={() => router.push('/account/edit')}
        />
        <ListItem
          icon="MapPin"
          title="Endereços"
          subtitle={
            addresses?.length
              ? `${addresses.length} salvo${addresses.length > 1 ? 's' : ''}`
              : 'Nenhum salvo'
          }
          onPress={() => router.push('/addresses')}
        />
        <ListItem icon="Receipt" title="Pagamentos" subtitle="Pix e cartões — em breve" />
      </Card>

      <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
        <ListItem
          icon="Briefcase"
          title="Quero trabalhar no Ajeita"
          subtitle="Receba pedidos perto de você"
          onPress={() => setProInfo((v) => !v)}
        />
        {proInfo ? (
          <View style={{ paddingBottom: t.space[4] }}>
            <Banner
              tone="info"
              icon="Info"
              message="O cadastro de profissionais abre na próxima atualização do app."
            />
          </View>
        ) : null}
      </Card>

      <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
        <ListItem icon="Question" title="Ajuda" subtitle="Dúvidas e suporte" />
        <ListItem icon="FileText" title="Termos e privacidade" />
        {__DEV__ ? (
          <ListItem
            icon="Sparkle"
            title="Design system"
            onPress={() => router.push('/design-system')}
          />
        ) : null}
      </Card>

      <Button
        label="Sair da conta"
        variant="secondary"
        icon="SignOut"
        fullWidth
        loading={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut();
        }}
      />
    </Screen>
  );
}
