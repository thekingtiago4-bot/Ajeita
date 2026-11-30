import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type ProCardData } from '@/ui/ProCard';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  PriceTag,
  ProCard,
  RatingSummary,
  Screen,
  Section,
  Skeleton,
  Text,
  TextField,
} from '@/ui';

/** Static samples for the component gallery only (never shown to users). */
const SAMPLE_PROS: ProCardData[] = [
  {
    id: 's1',
    name: 'Josué Andrade',
    craft: 'Marido de aluguel',
    verified: true,
    distanceKm: 2,
    ratingSum: 645,
    ratingCount: 132,
    completedJobs: 318,
    startingPriceCents: 9000,
  },
  {
    id: 's2',
    name: 'Caio Prates',
    craft: 'Piscineiro',
    verified: true,
    distanceKm: 4.5,
    ratingSum: 0,
    ratingCount: 0,
    completedJobs: 0,
    startingPriceCents: 12000,
  },
];

/** Living component gallery (DESIGN_SYSTEM §7). Dev-only entry from the account tab. */
export default function DesignSystemScreen() {
  const t = useTheme();
  const [chip, setChip] = useState('Hoje');
  const [phone, setPhone] = useState('');
  return (
    <Screen>
      <Button label="Voltar" variant="ghost" icon="ArrowLeft" onPress={() => router.back()} />
      <Text variant="display">Design system</Text>

      <Section title="Tipografia">
        <Text variant="title1">Título 1 — Bricolage</Text>
        <Text variant="title2">Título 2</Text>
        <Text variant="title3">Título 3 — Figtree</Text>
        <Text>Corpo: profissionais avaliados por quem contratou.</Text>
        <Text variant="bodySm" tone="secondary">
          Corpo pequeno secundário
        </Text>
        <Text variant="overline" tone="brand">
          Overline
        </Text>
      </Section>

      <Section title="Botões">
        <Button
          label="Pedir orçamentos"
          icon="ArrowRight"
          iconPosition="trailing"
          size="lg"
          fullWidth
        />
        <Button label="Ver perfil" variant="secondary" fullWidth />
        <Button label="Cancelar pedido" variant="danger" fullWidth />
        <Button label="Enviando" loading fullWidth />
        <Button label="Indisponível" disabled fullWidth />
      </Section>

      <Section title="Campos">
        <TextField
          label="Celular"
          prefix="+55"
          keyboardType="phone-pad"
          placeholder="(11) 98765-4321"
          value={phone}
          onChangeText={setPhone}
          hint="Enviaremos um código por SMS."
        />
        <TextField label="CPF" value="123" error="CPF inválido." onChangeText={() => undefined} />
      </Section>

      <Section title="Chips e selos">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {['Hoje', 'Amanhã', 'Esta semana'].map((c) => (
            <Chip key={c} label={c} selected={chip === c} onPress={() => setChip(c)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          <Badge label="Verificado" tone="brand" icon="SealCheck" />
          <Badge label="Novo" tone="info" />
          <Badge label="Concluído" tone="success" />
          <Badge label="Aguardando" tone="warning" />
          <Badge label="Cancelado" tone="danger" />
          <Badge label="Patrocinado" />
        </View>
      </Section>

      <Section title="Identidade e reputação">
        <View style={{ flexDirection: 'row', gap: t.space[4], alignItems: 'center' }}>
          <Avatar name="Josué Andrade" verified size="lg" />
          <Avatar name="Marlene Souza" />
          <Avatar name="Caio" size="sm" />
        </View>
        <RatingSummary ratingSum={645} ratingCount={132} completedJobs={318} />
        <RatingSummary ratingSum={0} ratingCount={0} />
        <View style={{ flexDirection: 'row', gap: t.space[6] }}>
          <PriceTag cents={18000} label="proposta" />
          <PriceTag cents={12000} maxCents={16000} label="estimativa" />
        </View>
      </Section>

      <Section title="Cards e listas">
        {SAMPLE_PROS.map((p) => (
          <ProCard key={p.id} pro={p} />
        ))}
        <Card>
          <ListItem
            icon="CalendarBlank"
            title="Faxina completa"
            subtitle="Sáb., 7 dez · 8h"
            onPress={() => undefined}
          />
          <ListItem icon="Receipt" title="Pagamento" subtitle="Pix · R$ 189" />
        </Card>
      </Section>

      <Section title="Estados">
        <Card>
          <View style={{ gap: t.space[2] }}>
            <Skeleton width="60%" height={18} />
            <Skeleton width="40%" />
            <Skeleton height={48} radius={t.radius.md} />
          </View>
        </Card>
        <Card variant="flat">
          <EmptyState
            title="Nenhum pedido ainda"
            body="Quando você pedir um serviço, ele aparece aqui."
            actionLabel="Explorar serviços"
            onAction={() => undefined}
          />
        </Card>
      </Section>
    </Screen>
  );
}
