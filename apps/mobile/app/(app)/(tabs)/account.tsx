import { formatBrPhone } from '@ajeita/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAddresses } from '@/features/addresses/useAddresses';
import { useAuth } from '@/features/auth/AuthProvider';
import { useMode } from '@/features/mode/ModeProvider';
import { useProProfile } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar, Button, Card, ListItem, Screen, Text } from '@/ui';

export default function AccountTab() {
  const t = useTheme();
  const { me, signOut } = useAuth();
  const { data: addresses } = useAddresses();
  const { data: pro } = useProProfile();
  const { canUsePro, setMode } = useMode();
  const [leaving, setLeaving] = useState(false);
  const name = me?.name ?? 'Você';
  const proEntry = !pro
    ? { title: 'Quero trabalhar no Ajeita', subtitle: 'Receba pedidos perto de você' }
    : pro.status === 'PENDING_REVIEW'
      ? { title: 'Cadastro profissional em análise', subtitle: 'Respondemos em até 2 dias úteis' }
      : pro.status === 'REJECTED'
        ? { title: 'Cadastro profissional', subtitle: 'Precisamos de um ajuste — toque para ver' }
        : pro.status === 'APPROVED'
          ? { title: 'Cadastro aprovado', subtitle: 'Toque para ativar o modo profissional' }
          : {
              title: 'Continuar cadastro profissional',
              subtitle: `${pro.checklist.filter((c) => c.done).length} de ${pro.checklist.length} etapas`,
            };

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
        <ListItem
          icon="CreditCard"
          title="Pagamentos"
          subtitle="Pix e cartões salvos"
          onPress={() => router.push('/account/cards')}
        />
      </Card>

      <Card padded={false} style={{ paddingHorizontal: t.space[4] }}>
        {canUsePro ? (
          <ListItem
            icon="Briefcase"
            title="Modo profissional"
            subtitle="Agenda, oportunidades e ganhos"
            onPress={() => {
              setMode('pro');
              router.replace('/agenda');
            }}
          />
        ) : (
          <ListItem
            icon="Briefcase"
            title={proEntry.title}
            subtitle={proEntry.subtitle}
            onPress={() => router.push(pro ? '/become-pro/hub' : '/become-pro')}
          />
        )}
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
