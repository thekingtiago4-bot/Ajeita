import {
  calculatePrice,
  centsFromDigits,
  DEFAULT_FEE_POLICY,
  formatBRL,
  formatCentsInput,
  formatSaoPaulo,
  saoPauloParts,
  saoPauloToUtc,
} from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOpportunity, useSendProposal, useWithdrawProposal } from '@/features/orders/useOrders';
import {
  EMPTY_MULTIDAY,
  MultiDayEditor,
  resolveMultiDay,
} from '@/features/multiday/MultiDayEditor';
import { StepScreen } from '@/features/pro/StepScreen';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  ErrorState,
  Icon,
  ScreenHeader,
  Skeleton,
  Text,
  TextField,
} from '@/ui';

const DAY = 86_400_000;
const HOURS = [8, 9, 10, 11, 13, 14, 15, 16, 17];

export default function OpportunityScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: o, isPending, isError, refetch } = useOpportunity(id ?? '');
  const send = useSendProposal(id ?? '');
  const withdraw = useWithdrawProposal(id ?? '');
  const [cents, setCents] = useState(0);
  const [message, setMessage] = useState('');
  const [multi, setMulti] = useState(EMPTY_MULTIDAY);
  const [now] = useState(() => new Date());

  // Dates inside the client's window (local São Paulo days), first one preselected.
  const days = useMemo(() => {
    if (!o) return [];
    const end = new Date(o.preferredEnd).getTime();
    const out: string[] = [];
    for (let i = 0; i < 15; i++) {
      const ts = Math.max(now.getTime(), new Date(o.preferredStart).getTime()) + i * DAY;
      if (ts > end + DAY) break;
      const d = saoPauloParts(new Date(ts)).date;
      if (!out.includes(d)) out.push(d);
    }
    return out;
  }, [o, now]);
  const [day, setDay] = useState<string | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const activeDay = day ?? days[0] ?? null;
  const start = activeDay && hour !== null ? saoPauloToUtc(activeDay, hour * 60) : null;
  const startValid = !!start && start.getTime() - now.getTime() >= 2 * 3_600_000;

  if (isPending) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          padding: t.size.screenGutter,
          gap: t.space[4],
        }}
      >
        <Skeleton height={28} width="60%" />
        <Skeleton height={160} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !o) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        <ErrorState
          message="Este pedido não está mais disponível."
          onRetry={() => void refetch()}
        />
      </SafeAreaView>
    );
  }

  const details = (
    <Card>
      <View style={{ gap: t.space[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
          <Icon name={o.category.icon} size={18} color={t.colors.primary} />
          <Text variant="bodySmStrong" tone="brand">
            {o.category.name}
          </Text>
        </View>
        <Text variant="title3">{o.title}</Text>
        <Text>{o.description}</Text>
        <Text variant="bodySm" tone="secondary">
          {o.clientFirstName} · {o.district ?? o.city} · {o.distanceKm.toLocaleString('pt-BR')} km
        </Text>
        <Text variant="bodySm" tone="secondary">
          Entre {formatSaoPaulo(o.preferredStart, false)} e {formatSaoPaulo(o.preferredEnd, false)}
        </Text>
      </View>
    </Card>
  );

  if (o.myProposal) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg }}
        edges={['top', 'left', 'right']}
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: t.size.screenGutter,
            gap: t.space[5],
            paddingBottom: t.space[8],
          }}
        >
          <ScreenHeader />
          <Text variant="title1">Sua proposta</Text>
          <Card>
            <View style={{ gap: t.space[2] }}>
              <Text variant="title1" tabular>
                {formatBRL(o.myProposal.priceCents)}
              </Text>
              <Text tone="secondary">{formatSaoPaulo(o.myProposal.proposedStart)}</Text>
              <Badge
                label={
                  {
                    SENT: 'Aguardando o cliente',
                    ACCEPTED: 'Aceita — você foi contratado',
                    DECLINED: 'O cliente escolheu outra proposta',
                    WITHDRAWN: 'Retirada',
                    EXPIRED: 'Expirada',
                  }[o.myProposal.status]
                }
                tone={
                  o.myProposal.status === 'ACCEPTED'
                    ? 'success'
                    : o.myProposal.status === 'SENT'
                      ? 'brand'
                      : 'neutral'
                }
              />
            </View>
          </Card>
          {details}
          {o.myProposal.conversationId ? (
            <Button
              label="Conversar com o cliente"
              variant="secondary"
              icon="ChatCircle"
              fullWidth
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: o.myProposal?.conversationId ?? '' },
                })
              }
            />
          ) : null}
          {o.myProposal.status === 'ACCEPTED' ? (
            <Button label="Ver na agenda" fullWidth onPress={() => router.replace('/agenda')} />
          ) : o.myProposal.status === 'SENT' ? (
            <Button
              label="Retirar proposta"
              variant="ghost"
              fullWidth
              loading={withdraw.isPending}
              onPress={() => withdraw.mutate(o.myProposal?.id ?? '')}
            />
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const md = resolveMultiDay(multi, cents);
  const total = md.cents;
  const net =
    total > 0
      ? calculatePrice(total, { ...DEFAULT_FEE_POLICY, commissionBps: o.commissionBps })
          .professionalNetCents
      : 0;
  return (
    <StepScreen
      step={`${o.proposalCount} de ${o.maxProposals} propostas enviadas`}
      title="Enviar proposta"
      saveLabel={total >= 1000 ? `Enviar proposta de ${formatBRL(total)}` : 'Enviar proposta'}
      canSave={total >= 1000 && startValid && !md.error}
      saving={send.isPending}
      error={send.error}
      onSave={() =>
        start &&
        send.mutate({
          priceCents: total,
          proposedStart: start.toISOString(),
          message: message.trim() || undefined,
          multiDay: md.payload,
        })
      }
    >
      {details}
      <MultiDayEditor value={multi} onChange={setMulti} />
      {multi.multi && multi.useStages ? null : (
        <TextField
          label="Seu preço"
          value={cents ? formatCentsInput(cents) : ''}
          onChangeText={(v) => setCents(centsFromDigits(v))}
          keyboardType="number-pad"
          placeholder="R$ 0,00"
          error={cents > 0 && cents < 1000 ? 'Valor mínimo de R$ 10.' : null}
        />
      )}
      {md.error && multi.stages.some((s) => s.cents > 0) ? (
        <Text variant="bodySm" tone="danger">
          {md.error}
        </Text>
      ) : null}
      {total >= 1000 ? (
        <Banner
          tone="brand"
          icon="HandCoins"
          message={`Você recebe ${formatBRL(net)} (comissão de ${o.commissionBps / 100}% só se for contratado e concluir).`}
        />
      ) : null}
      <View style={{ gap: t.space[2] }}>
        <Text variant="bodySmStrong">
          {multi.multi ? 'Quando você começa' : 'Quando você pode ir'}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: t.space[2], paddingHorizontal: t.size.screenGutter }}
          style={{ marginHorizontal: -t.size.screenGutter }}
        >
          {days.map((d) => (
            <Chip
              key={d}
              label={new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'UTC',
              })}
              selected={d === activeDay}
              onPress={() => setDay(d)}
            />
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {HOURS.map((h) => (
            <Chip
              key={h}
              label={`${String(h).padStart(2, '0')}:00`}
              selected={hour === h}
              onPress={() => setHour(h)}
            />
          ))}
        </View>
        {start && !startValid ? (
          <Text variant="bodySm" tone="danger">
            Escolha um horário a partir de daqui a 2 horas.
          </Text>
        ) : null}
      </View>
      <TextField
        label="Mensagem ao cliente (opcional)"
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={600}
        placeholder="Ex.: Levo todo o material. O valor inclui a limpeza no final."
        hint="Não inclua telefone ou redes sociais — a conversa acontece pelo app."
        style={{ minHeight: 80, textAlignVertical: 'top' }}
      />
    </StepScreen>
  );
}
