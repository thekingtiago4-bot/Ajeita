import { bookableStarts, formatAddressLine, formatBRL, saoPauloParts } from '@ajeita/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useDefaultAddress } from '@/features/addresses/useAddresses';
import { useCreatePackageBooking } from '@/features/orders/useOrders';
import { StepScreen } from '@/features/pro/StepScreen';
import { usePublicProfessional, useSearchOrigin } from '@/features/search/useSearch';
import { useTheme } from '@/theme/ThemeProvider';
import { Card, Chip, EmptyState, Skeleton, Text } from '@/ui';

const DAY = 86_400_000;

export default function NewPackageBookingScreen() {
  const t = useTheme();
  const { pro: proId, pkg: packageId } = useLocalSearchParams<{ pro: string; pkg: string }>();
  const { origin } = useSearchOrigin();
  const address = useDefaultAddress();
  const { data: pro, isPending } = usePublicProfessional(proId ?? '', origin);
  const create = useCreatePackageBooking();
  const pkg = pro?.packages.find((p) => p.id === packageId);
  const [now] = useState(() => new Date());

  const days = useMemo(() => {
    if (!pro || !pkg) return [];
    return Array.from(
      { length: 14 },
      (_, i) => saoPauloParts(new Date(now.getTime() + i * DAY)).date,
    )
      .map((date) => ({
        date,
        starts: bookableStarts(pro.availability, date, pkg.durationMin, now),
      }))
      .filter((d) => d.starts.length > 0);
  }, [pro, pkg, now]);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const activeDay = days.find((d) => d.date === (day ?? days[0]?.date));

  const dayLabel = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const timeLabel = (d: Date) =>
    d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });

  if (isPending) {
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
      step={pro?.displayName ?? 'Contratar'}
      title="Escolha dia e horário"
      saveLabel={pkg ? `Reservar por ${formatBRL(pkg.priceCents)}` : 'Reservar'}
      canSave={!!pkg && !!start && !!address}
      saving={create.isPending}
      error={create.error}
      onSave={() =>
        pkg &&
        start &&
        address &&
        create.mutate(
          { packageId: pkg.id, addressId: address.id, scheduledStart: start },
          { onSuccess: (b) => router.replace({ pathname: '/booking/[id]', params: { id: b.id } }) },
        )
      }
    >
      {!pkg ? (
        <EmptyState title="Pacote indisponível" body="Este pacote não está mais disponível." />
      ) : (
        <>
          <Card variant="flat">
            <View style={{ gap: 2 }}>
              <Text variant="bodyStrong">{pkg.title}</Text>
              <Text variant="bodySm" tone="secondary">
                Cerca de {Math.max(1, Math.round(pkg.durationMin / 60))}h ·{' '}
                {formatBRL(pkg.priceCents)}
              </Text>
            </View>
          </Card>
          {days.length === 0 ? (
            <EmptyState
              icon="CalendarBlank"
              title="Sem horários nas próximas 2 semanas"
              body="Peça um orçamento para combinar outra data."
            />
          ) : (
            <>
              <View style={{ gap: t.space[2] }}>
                <Text variant="bodySmStrong">Dia</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{
                    gap: t.space[2],
                    paddingHorizontal: t.size.screenGutter,
                  }}
                  style={{ marginHorizontal: -t.size.screenGutter }}
                >
                  {days.map((d) => (
                    <Chip
                      key={d.date}
                      label={dayLabel(d.date)}
                      selected={d.date === activeDay?.date}
                      onPress={() => {
                        setDay(d.date);
                        setStart(null);
                      }}
                    />
                  ))}
                </ScrollView>
              </View>
              <View style={{ gap: t.space[2] }}>
                <Text variant="bodySmStrong">Horário de início</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
                  {activeDay?.starts.map((s) => (
                    <Chip
                      key={s.toISOString()}
                      label={timeLabel(s)}
                      selected={start === s.toISOString()}
                      onPress={() => setStart(s.toISOString())}
                    />
                  ))}
                </View>
              </View>
            </>
          )}
          <View style={{ gap: t.space[2] }}>
            <Text variant="bodySmStrong">Onde</Text>
            <Text tone="secondary">
              {address ? formatAddressLine(address) : 'Adicione um endereço no seu perfil.'}
            </Text>
          </View>
          <Text variant="caption" tone="secondary">
            Você paga na próxima tela. Sem custo para cancelar até 2 horas antes.
          </Text>
        </>
      )}
    </StepScreen>
  );
}
