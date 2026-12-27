import { DISPATCH_WAVES_KM, formatBRL } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCancelUrgent, useUrgentCall } from '@/features/urgent/useUrgent';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Banner,
  BottomBar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

const SEARCH_MS = DISPATCH_WAVES_KM.length * 30_000;

export default function UrgentCallScreen() {
  const t = useTheme();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const call = useUrgentCall(id);
  const cancel = useCancelUrgent(id);
  const u = call.data;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (u?.status !== 'SEARCHING') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [u?.status]);

  // Someone accepted: the order continues on the regular booking screen (already paid).
  useEffect(() => {
    if (u?.status === 'ASSIGNED' && u.bookingId)
      router.replace({ pathname: '/booking/[id]', params: { id: u.bookingId } });
  }, [u?.status, u?.bookingId]);

  const frame = (children: React.ReactNode, footer?: React.ReactNode) => (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <View style={{ flex: 1, paddingHorizontal: t.size.screenGutter, gap: t.space[5] }}>
        <ScreenHeader />
        {children}
      </View>
      {footer ? <BottomBar>{footer}</BottomBar> : null}
    </SafeAreaView>
  );

  if (call.isPending) return frame(<Skeleton height={200} radius={t.radius.lg} />);
  if (call.isError || !u) return frame(<ErrorState onRetry={() => void call.refetch()} />);

  if (u.status === 'NO_PROFESSIONAL' || u.status === 'CANCELLED') {
    const none = u.status === 'NO_PROFESSIONAL';
    return frame(
      <EmptyState
        icon={none ? 'Warning' : 'Check'}
        title={none ? 'Ninguém disponível agora' : 'Chamado cancelado'}
        body={
          none
            ? `Não encontramos ${u.category.name.toLowerCase()} online num raio de ${u.radiusKm} km. Nada foi cobrado.`
            : 'Nada foi cobrado.'
        }
        actionLabel="Chamar de novo"
        onAction={() =>
          router.replace({ pathname: '/urgent/new', params: { category: u.category.slug } })
        }
      />,
      <Button
        label="Voltar ao início"
        variant="secondary"
        fullWidth
        onPress={() => router.replace('/')}
      />,
    );
  }

  if (u.status === 'ASSIGNED') return frame(<Skeleton height={200} radius={t.radius.lg} />);

  const elapsed = Math.max(0, now - Date.parse(u.createdAt));
  const progress = Math.min(1, elapsed / SEARCH_MS);
  const left = Math.max(0, Math.ceil((Date.parse(u.searchEndsAt) - now) / 1000));

  return frame(
    <>
      <View style={{ gap: t.space[2] }}>
        <Text variant="overline" tone="brand">
          {u.category.name}
        </Text>
        <Text variant="title1" accessibilityLiveRegion="polite">
          Procurando quem está mais perto…
        </Text>
        <Text tone="secondary">
          {u.notifiedCount === 0
            ? `Buscando num raio de ${u.radiusKm} km.`
            : `Avisamos ${u.notifiedCount} ${u.notifiedCount === 1 ? 'profissional' : 'profissionais'} num raio de ${u.radiusKm} km.`}
        </Text>
      </View>

      <View style={{ gap: t.space[2] }}>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={{
            height: t.space[2],
            borderRadius: t.radius.pill,
            backgroundColor: t.colors.surfaceMuted,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${progress * 100}%`,
              height: '100%',
              backgroundColor: t.colors.primary,
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {DISPATCH_WAVES_KM.map((km, i) => (
            <Text key={km} variant="caption" tone={i <= u.wave ? 'brand' : 'secondary'}>
              {km} km
            </Text>
          ))}
        </View>
        <Text variant="bodySm" tone="secondary" tabular>
          Tempo restante: {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </Text>
      </View>

      <Card variant="flat">
        <View style={{ gap: t.space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
            <Icon name="MapPin" size={18} color={t.colors.primary} weight="fill" />
            <Text variant="bodySm" style={{ flexShrink: 1 }}>
              {u.pickupLabel}
            </Text>
          </View>
          {u.destinationLabel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
              <Icon name="Truck" size={18} color={t.colors.primary} />
              <Text variant="bodySm" style={{ flexShrink: 1 }}>
                {u.destinationLabel}
              </Text>
            </View>
          ) : null}
          <Text variant="bodySmStrong">
            {formatBRL(u.quote.minCents)} – {formatBRL(u.quote.maxCents)}
          </Text>
        </View>
      </Card>

      <Banner
        icon="ShieldCheck"
        message="Cancelar agora é grátis. Só cobramos se alguém aceitar."
      />
    </>,
    <Button
      label="Cancelar chamado"
      variant="secondary"
      fullWidth
      loading={cancel.isPending}
      onPress={() => cancel.mutate()}
    />,
  );
}
