import {
  type BookingDto,
  centsFromDigits,
  classifyFinalPrice,
  formatBRL,
  formatCentsInput,
  maxWithApproval,
} from '@ajeita/shared';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Card, Icon, Skeleton, Text, TextField } from '@/ui';
import { openMap } from './mapLink';
import { useAnswerPrice, useFinalPrice, useShareLocation, useTracking } from './useUrgent';

const HEADING_OUT: BookingDto['status'][] = ['CONFIRMED', 'EN_ROUTE'];
const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;

/** Urgent-only parts of the booking screen: live position and final price (DEC-035). */
export function UrgentBookingSection({ b }: { b: BookingDto }) {
  if (b.mode !== 'URGENT' || !b.urgent) return null;
  const isClient = b.viewerRole === 'CLIENT';
  const headingOut = HEADING_OUT.includes(b.status);
  return (
    <>
      {headingOut ? isClient ? <ClientTracking b={b} /> : <ProSharing b={b} /> : null}
      {b.allowedActions.includes('SET_FINAL_PRICE') ? <FinalPriceForm b={b} /> : null}
      {b.allowedActions.includes('ANSWER_PRICE') ? <PriceApproval b={b} /> : null}
      {!isClient && b.urgent.priceChange ? (
        <Banner
          tone="info"
          icon="Clock"
          message={`Aguardando o cliente aprovar ${formatBRL(b.urgent.priceChange.proposedCents)}. Se ele recusar, vale o máximo combinado (${formatBRL(b.urgent.capCents ?? b.price.serviceCents)}).`}
        />
      ) : null}
    </>
  );
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

function ClientTracking({ b }: { b: BookingDto }) {
  const t = useTheme();
  const { data: tr, isPending } = useTracking(b.id, true);
  const now = useNow(5000);
  const name = b.professional.displayName.split(' ')[0] ?? 'O profissional';
  if (isPending) return <Skeleton height={120} radius={t.radius.lg} />;
  if (!tr?.sharing || tr.distanceM === null || !tr.position) {
    return (
      <Card variant="flat">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
          <Icon name="MapPin" color={t.colors.primary} />
          <Text variant="bodySm" tone="secondary" style={{ flex: 1 }}>
            Assim que {name} sair, você acompanha a distância e o tempo de chegada aqui.
          </Text>
        </View>
      </Card>
    );
  }
  const position = tr.position;
  const ago = tr.updatedAt ? Math.max(0, Math.round((now - Date.parse(tr.updatedAt)) / 1000)) : 0;
  const arrived = tr.distanceM < 100;
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <Text variant="overline" tone="brand">
          Ao vivo
        </Text>
        <Text variant="title3" accessibilityLiveRegion="polite">
          {arrived
            ? `${name} chegou ao local`
            : `${name} está a ${km(tr.distanceM)} · chega em cerca de ${tr.etaMin ?? '–'} min`}
        </Text>
        {tr.progress !== null ? (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Caminho até você"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(tr.progress * 100) }}
            style={{
              height: t.space[2],
              borderRadius: t.radius.pill,
              backgroundColor: t.colors.surfaceMuted,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${Math.max(4, tr.progress * 100)}%`,
                height: '100%',
                backgroundColor: t.colors.primary,
              }}
            />
          </View>
        ) : null}
        <Text variant="caption" tone="secondary">
          Atualizado {ago < 10 ? 'agora' : `há ${ago} s`} · posição compartilhada só até a chegada
        </Text>
        <Button
          label="Ver no mapa"
          variant="secondary"
          icon="MapPin"
          fullWidth
          onPress={() => openMap(position, b.professional.displayName)}
        />
      </View>
    </Card>
  );
}

function ProSharing({ b }: { b: BookingDto }) {
  const t = useTheme();
  const state = useShareLocation(b.id, true);
  const target = b.urgent?.pickup ?? null;
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
          <Icon name="Crosshair" color={state === 'denied' ? t.colors.danger : t.colors.primary} />
          <Text variant="bodySm" style={{ flex: 1 }}>
            {state === 'denied'
              ? 'Ative a localização: o cliente acompanha sua chegada pelo app.'
              : `${b.client.firstName} acompanha sua chegada. Paramos de compartilhar quando você iniciar o serviço.`}
          </Text>
        </View>
        {target ? (
          <Button
            label="Abrir rota no mapa"
            variant="secondary"
            icon="MapPin"
            fullWidth
            onPress={() => openMap(target, b.urgent?.pickupLabel ?? 'Cliente')}
          />
        ) : null}
      </View>
    </Card>
  );
}

function FinalPriceForm({ b }: { b: BookingDto }) {
  const t = useTheme();
  const cap = b.urgent?.capCents ?? b.price.serviceCents;
  const max = maxWithApproval(cap);
  const [cents, setCents] = useState(b.price.serviceCents);
  const [reason, setReason] = useState('');
  const save = useFinalPrice(b.id);
  const kind = cents >= 1000 ? classifyFinalPrice(cap, cents) : null;
  const err =
    cents > 0 && cents < 1000
      ? 'Valor mínimo de R$ 10.'
      : kind === 'TOO_HIGH'
        ? `O máximo, com aprovação do cliente, é ${formatBRL(max)}.`
        : null;
  const needsReason = kind === 'NEEDS_APPROVAL';
  const canSave =
    kind !== null && kind !== 'TOO_HIGH' && (!needsReason || reason.trim().length >= 3);
  return (
    <Card>
      <View style={{ gap: t.space[3] }}>
        <Text variant="title3">Valor final do serviço</Text>
        <Text variant="bodySm" tone="secondary">
          Estimado: {formatBRL(b.price.serviceCents)} · máximo combinado: {formatBRL(cap)}. Acima do
          máximo (até {formatBRL(max)}) o cliente precisa aprovar.
        </Text>
        <TextField
          label="Valor final"
          value={cents ? formatCentsInput(cents) : ''}
          onChangeText={(v) => setCents(centsFromDigits(v))}
          keyboardType="number-pad"
          placeholder="R$ 0,00"
          error={err}
        />
        {needsReason ? (
          <TextField
            label="Motivo para o cliente"
            placeholder="Ex.: a câmara de ar também precisou ser trocada"
            value={reason}
            onChangeText={setReason}
            maxLength={200}
          />
        ) : null}
        {save.error instanceof ApiError ? (
          <Banner tone="danger" icon="Warning" message={save.error.message} />
        ) : null}
        <Button
          label={needsReason ? 'Pedir aprovação do cliente' : 'Definir valor final'}
          fullWidth
          disabled={!canSave}
          loading={save.isPending}
          onPress={() =>
            save.mutate({ priceCents: cents, ...(needsReason ? { reason: reason.trim() } : {}) })
          }
        />
      </View>
    </Card>
  );
}

function PriceApproval({ b }: { b: BookingDto }) {
  const t = useTheme();
  const answer = useAnswerPrice(b.id);
  const change = b.urgent?.priceChange;
  const cap = b.urgent?.capCents ?? b.price.serviceCents;
  if (!change) return null;
  return (
    <Card style={{ borderWidth: 1.5, borderColor: t.colors.accent }}>
      <View style={{ gap: t.space[3] }}>
        <Text variant="overline" tone="secondary">
          Aprovação necessária
        </Text>
        <Text variant="title3">
          {b.professional.displayName.split(' ')[0]} pediu {formatBRL(change.proposedCents)}
        </Text>
        <Text variant="bodySm" tone="secondary">
          Você aceitou pagar até {formatBRL(cap)} ao chamar. Se recusar, o serviço fica por{' '}
          {formatBRL(cap)}.
        </Text>
        {change.reason ? <Text variant="bodySm">“{change.reason}”</Text> : null}
        {answer.error instanceof ApiError ? (
          <Banner tone="danger" icon="Warning" message={answer.error.message} />
        ) : null}
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Recusar"
              variant="secondary"
              fullWidth
              disabled={answer.isPending}
              onPress={() => answer.mutate(false)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label={`Aprovar ${formatBRL(change.proposedCents)}`}
              fullWidth
              loading={answer.isPending}
              onPress={() => answer.mutate(true)}
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
