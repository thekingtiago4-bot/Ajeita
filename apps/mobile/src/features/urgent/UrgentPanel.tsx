import { type DispatchOfferDto, formatBRL } from '@ajeita/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, Banner, Button, Card, Icon, Text } from '@/ui';
import { currentPosition } from './useCurrentPlace';
import { useDispatchOffers, usePresence, useRespondOffer, useSetPresence } from './useUrgent';

/** Keeps the position fresh while online (the API ignores positions older than 5 min). */
const HEARTBEAT_MS = 60_000;

/** Online toggle + incoming urgent calls. Renders nothing for pros without urgent services. */
export function UrgentPanel() {
  const t = useTheme();
  const presence = usePresence();
  const setPresence = useSetPresence();
  const online = presence.data?.online ?? false;
  const offers = useDispatchOffers(online);
  const [locError, setLocError] = useState(false);
  const { mutate } = setPresence;

  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => {
      void currentPosition().then((location) => location && mutate({ online: true, location }));
    }, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [online, mutate]);

  if (!presence.data || presence.data.urgentCategories.length === 0) return null;

  const toggle = async (next: boolean) => {
    setLocError(false);
    if (!next) return mutate({ online: false });
    const location = await currentPosition().catch(() => null);
    if (!location) return setLocError(true);
    mutate({ online: true, location });
  };

  const list = offers.data ?? [];
  return (
    <View style={{ gap: t.space[3] }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
          <View
            style={{
              width: t.size.touchTarget,
              height: t.size.touchTarget,
              borderRadius: t.radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: online ? t.colors.primary : t.colors.surfaceMuted,
            }}
          >
            <Icon
              name="Lightning"
              size={22}
              color={online ? t.colors.accent : t.colors.textSecondary}
              weight="fill"
            />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{online ? 'Você está online' : 'Chamados urgentes'}</Text>
            <Text variant="bodySm" tone="secondary">
              {online
                ? 'Recebendo chamados perto de você. Desligue quando parar.'
                : 'Fique online para receber chamados de quem precisa agora.'}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Receber chamados urgentes"
            value={online}
            disabled={setPresence.isPending}
            onValueChange={(v) => void toggle(v)}
            trackColor={{ false: t.colors.borderStrong, true: t.colors.primary }}
            thumbColor={t.colors.surface}
            // react-native-web colors the active thumb separately (not in the RN types)
            {...{ activeThumbColor: t.colors.surface }}
          />
        </View>
      </Card>
      {locError ? (
        <Banner
          tone="warning"
          icon="Warning"
          message="Ative a localização para ficar online. Ela só é usada enquanto você estiver online."
        />
      ) : null}
      {setPresence.error instanceof ApiError ? (
        <Banner tone="danger" icon="Warning" message={setPresence.error.message} />
      ) : null}
      {online && list.length > 0 ? list.map((o) => <OfferCard key={o.id} offer={o} />) : null}
    </View>
  );
}

function OfferCard({ offer }: { offer: DispatchOfferDto }) {
  const t = useTheme();
  const respond = useRespondOffer();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(offer.expiresAt) - now) / 1000));
  const taken = respond.error instanceof ApiError ? respond.error.message : null;
  const km = (n: number) => String(n).replace('.', ',');

  return (
    <Card style={{ borderWidth: 1.5, borderColor: t.colors.accent }}>
      <View style={{ gap: t.space[3] }}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Badge label="Chamado urgente" tone="warning" icon="Lightning" />
          <Text
            variant="bodySmStrong"
            tone={left <= 10 ? 'danger' : 'secondary'}
            tabular
            accessibilityLiveRegion="polite"
          >
            {left > 0 ? `${left}s` : 'Ainda aberto'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[3] }}>
          <Icon name={offer.category.icon} size={28} color={t.colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="title3">{offer.category.name}</Text>
            <Text variant="bodySm" tone="secondary">
              A {km(offer.distanceKm)} km de você
              {offer.tripKm ? ` · trajeto de ${km(offer.tripKm)} km` : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="caption" tone="secondary">
              Você recebe
            </Text>
            <Text variant="title3" tone="brand">
              {formatBRL(offer.professionalNetCents)}
            </Text>
          </View>
        </View>
        {offer.note ? (
          <Text variant="bodySm" numberOfLines={2}>
            “{offer.note}”
          </Text>
        ) : null}
        {taken ? <Banner tone="info" icon="Info" message={taken} /> : null}
        <View style={{ flexDirection: 'row', gap: t.space[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label="Recusar"
              variant="secondary"
              fullWidth
              disabled={respond.isPending}
              onPress={() => respond.mutate({ id: offer.id, accept: false })}
            />
          </View>
          <View style={{ flex: 2 }}>
            <Button
              label="Aceitar chamado"
              fullWidth
              loading={respond.isPending}
              onPress={() =>
                respond.mutate(
                  { id: offer.id, accept: true },
                  {
                    onSuccess: (r) =>
                      r && router.push({ pathname: '/booking/[id]', params: { id: r.bookingId } }),
                  },
                )
              }
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
