import { formatAddressLine, formatBRL, type LatLng, requiresDestination } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAddresses } from '@/features/addresses/useAddresses';
import { useCategories } from '@/features/catalog/useCategories';
import { StepScreen } from '@/features/pro/StepScreen';
import { useCurrentPlace } from '@/features/urgent/useCurrentPlace';
import { useCreateUrgent, useUrgentQuote } from '@/features/urgent/useUrgent';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Card, Chip, EmptyState, Icon, Skeleton, Text, TextField } from '@/ui';

type Place = { point: LatLng; label: string };

export default function NewUrgentScreen() {
  const t = useTheme();
  const { category: slug = '' } = useLocalSearchParams<{ category: string }>();
  const { data: categories, isPending: loadingCats } = useCategories();
  const category = categories?.find((c) => c.slug === slug);
  const { data: addresses = [] } = useAddresses();
  const saved = addresses.filter((a) => a.location !== null);
  const needsDestination = requiresDestination(slug);
  const gps = useCurrentPlace();
  const [pickupSource, setPickupSource] = useState<string>('gps'); // 'gps' or a saved address id;
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<'PIX' | 'CARD'>('PIX');
  const create = useCreateUrgent();
  const { locate } = gps;

  useEffect(() => {
    void locate();
  }, [locate]);

  const placeOf = (id: string): Place | null => {
    const a = saved.find((x) => x.id === id);
    return a?.location ? { point: a.location, label: formatAddressLine(a) } : null;
  };
  const pickup: Place | null =
    pickupSource === 'gps'
      ? gps.state.status === 'ok'
        ? { point: gps.state.point, label: gps.state.label }
        : null
      : placeOf(pickupSource);
  const destination = needsDestination && destinationId ? placeOf(destinationId) : null;
  const ready = !!pickup && (!needsDestination || !!destination);

  const quoteInput = useMemo(
    () =>
      ready && pickup
        ? {
            categorySlug: slug,
            pickup: pickup.point,
            ...(destination ? { destination: destination.point } : {}),
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- points are compared by value below
    [
      ready,
      slug,
      pickup?.point.lat,
      pickup?.point.lng,
      destination?.point.lat,
      destination?.point.lng,
    ],
  );
  const quote = useUrgentQuote(quoteInput);
  const q = quote.data;

  const onSave = () => {
    if (!pickup || !q) return;
    create.mutate(
      {
        categorySlug: slug,
        pickup: pickup.point,
        pickupLabel: pickup.label,
        ...(destination
          ? { destination: destination.point, destinationLabel: destination.label }
          : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        method,
      },
      {
        onSuccess: (u) => router.replace({ pathname: '/urgent/[id]', params: { id: u.id } }),
        onError: (e) => {
          const id =
            (e instanceof ApiError && (e.details as { id?: string } | undefined)?.id) || null;
          if (e instanceof ApiError && e.code === 'URGENT_ALREADY_ACTIVE' && id)
            router.replace({ pathname: '/urgent/[id]', params: { id } });
        },
      },
    );
  };

  if (loadingCats) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          padding: t.size.screenGutter,
          gap: t.space[4],
        }}
      >
        <Skeleton height={28} width="60%" />
        <Skeleton height={140} radius={t.radius.lg} />
      </View>
    );
  }

  return (
    <StepScreen
      step="Chamado urgente"
      title={category ? `${category.name} agora` : 'Chamado urgente'}
      subtitle="Chamamos quem está online mais perto. Você só paga se alguém aceitar."
      saveLabel={q ? `Chamar agora · até ${formatBRL(q.maxCents)}` : 'Chamar agora'}
      canSave={ready && !!q && !quote.isFetching}
      saving={create.isPending}
      error={create.error}
      onSave={onSave}
    >
      {!category || category.mode === 'SCHEDULED' ? (
        <EmptyState
          title="Serviço indisponível"
          body="Este serviço não atende chamados urgentes."
        />
      ) : (
        <>
          <View style={{ gap: t.space[2] }}>
            <Text variant="bodySmStrong">
              {needsDestination ? 'Onde está o veículo?' : 'Onde você está?'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
              <Chip
                label="Localização atual"
                selected={pickupSource === 'gps'}
                onPress={() => setPickupSource('gps')}
              />
              {saved.map((a) => (
                <Chip
                  key={a.id}
                  label={a.label ?? a.street}
                  selected={pickupSource === a.id}
                  onPress={() => setPickupSource(a.id)}
                />
              ))}
            </View>
            {pickupSource === 'gps' ? (
              gps.state.status === 'locating' || gps.state.status === 'idle' ? (
                <Text variant="bodySm" tone="secondary">
                  Buscando sua localização…
                </Text>
              ) : gps.state.status === 'ok' ? (
                <PlaceLine icon="MapPin" text={gps.state.label} />
              ) : (
                <Banner
                  tone="warning"
                  icon="Warning"
                  message={
                    gps.state.status === 'denied'
                      ? 'Sem permissão de localização. Escolha um endereço salvo ou permita o acesso nas configurações.'
                      : 'Não conseguimos sua localização. Tente de novo ou escolha um endereço salvo.'
                  }
                />
              )
            ) : pickup ? (
              <PlaceLine icon="MapPin" text={pickup.label} />
            ) : null}
          </View>

          {needsDestination ? (
            <View style={{ gap: t.space[2] }}>
              <Text variant="bodySmStrong">Para onde levar?</Text>
              {saved.length === 0 ? (
                <Text variant="bodySm" tone="secondary">
                  Salve o endereço da oficina ou de casa em Conta › Endereços para escolher aqui.
                </Text>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
                  {saved.map((a) => (
                    <Chip
                      key={a.id}
                      label={a.label ?? a.street}
                      selected={destinationId === a.id}
                      onPress={() => setDestinationId(a.id)}
                    />
                  ))}
                </View>
              )}
              {destination ? <PlaceLine icon="Truck" text={destination.label} /> : null}
            </View>
          ) : null}

          {ready ? (
            <Card variant="flat">
              {q ? (
                <View style={{ gap: t.space[2] }}>
                  <Text variant="overline" tone="secondary">
                    Preço estimado
                  </Text>
                  <Text variant="title2">
                    {formatBRL(q.minCents)} – {formatBRL(q.maxCents)}
                  </Text>
                  <Text variant="bodySm" tone="secondary">
                    {q.onlineNearby === 0
                      ? 'Ninguém online por perto agora, mas avisamos assim que alguém ficar disponível nos próximos 2 minutos.'
                      : `${q.onlineNearby} ${q.onlineNearby === 1 ? 'profissional online' : 'profissionais online'} perto de você${
                          q.etaMin ? ` · chega em cerca de ${q.etaMin} min` : ''
                        }`}
                  </Text>
                  {needsDestination ? (
                    <Text variant="bodySm" tone="secondary">
                      Trajeto estimado: {String(q.pricedKm).replace('.', ',')} km
                    </Text>
                  ) : null}
                </View>
              ) : quote.isError ? (
                <Text tone="secondary">
                  {quote.error instanceof ApiError
                    ? quote.error.message
                    : 'Não foi possível calcular o preço.'}
                </Text>
              ) : (
                <Skeleton height={64} />
              )}
            </Card>
          ) : null}

          <TextField
            label="Detalhes (opcional)"
            placeholder={
              needsDestination
                ? 'Ex.: carro não liga, está na garagem'
                : 'Ex.: pneu traseiro furado'
            }
            value={note}
            onChangeText={setNote}
            maxLength={300}
          />

          <View style={{ gap: t.space[2] }}>
            <Text variant="bodySmStrong">Pagamento</Text>
            <View style={{ flexDirection: 'row', gap: t.space[2] }}>
              <Chip label="Pix" selected={method === 'PIX'} onPress={() => setMethod('PIX')} />
              <Chip label="Cartão" selected={method === 'CARD'} onPress={() => setMethod('CARD')} />
            </View>
          </View>

          <Banner
            icon="ShieldCheck"
            message="Reservamos o valor máximo e só cobramos se um profissional aceitar. O preço final nunca passa do máximo sem a sua aprovação."
          />
        </>
      )}
    </StepScreen>
  );
}

function PlaceLine({ icon, text }: { icon: 'MapPin' | 'Truck'; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[2] }}>
      <Icon name={icon} size={18} color={t.colors.primary} weight="fill" />
      <Text variant="bodySm" style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </View>
  );
}
