import { formatAddressLine, type LatLng, SERVICE_RADIUS_OPTIONS_KM } from '@ajeita/shared';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAddresses } from '@/features/addresses/useAddresses';
import { StepScreen } from '@/features/pro/StepScreen';
import { useProProfile, useUpdatePro } from '@/features/pro/usePro';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Chip, Icon, Text } from '@/ui';

type Source = { kind: 'gps' } | { kind: 'address'; id: string } | { kind: 'saved' };

export default function AreaStep() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const { data: addresses = [] } = useAddresses();
  const update = useUpdatePro();
  const withPoint = addresses.filter((a) => a.location);
  const [point, setPoint] = useState<LatLng | null>(profile?.baseLocation ?? null);
  const [source, setSource] = useState<Source | null>(
    profile?.baseLocation ? { kind: 'saved' } : null,
  );
  const [radius, setRadius] = useState<number>(profile?.serviceRadiusKm ?? 10);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const locate = async () => {
    setLocating(true);
    setNotice(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== Location.PermissionStatus.GRANTED) {
        setNotice('Sem permissão de localização. Escolha um endereço salvo.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setSource({ kind: 'gps' });
    } catch {
      setNotice('Não conseguimos obter sua localização agora.');
    } finally {
      setLocating(false);
    }
  };

  const option = (
    key: string,
    active: boolean,
    title: string,
    subtitle: string,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        gap: t.space[3],
        alignItems: 'center',
        padding: t.space[4],
        borderRadius: t.radius.lg,
        borderWidth: active ? 2 : 1,
        borderColor: active ? t.colors.primary : t.colors.border,
        backgroundColor: active ? t.colors.primarySubtle : t.colors.surface,
      }}
    >
      <Icon
        name="MapPin"
        weight={active ? 'fill' : 'regular'}
        color={active ? t.colors.primary : t.colors.textSecondary}
      />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="bodySm" tone="secondary">
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );

  return (
    <StepScreen
      step="Etapa 3 de 4"
      title="Onde você atende"
      subtitle="Escolha um ponto de partida e até onde você vai. Você só recebe pedidos dentro desse raio."
      canSave={!!point}
      saving={update.isPending}
      error={update.error}
      onSave={() =>
        point &&
        update.mutate(
          { baseLocation: point, serviceRadiusKm: radius },
          { onSuccess: () => router.back() },
        )
      }
    >
      <View style={{ gap: t.space[3] }}>
        <Text variant="bodySmStrong">Ponto de partida</Text>
        {source?.kind === 'saved'
          ? option('saved', true, 'Local já informado', 'Mantido do seu cadastro', () => undefined)
          : null}
        {source?.kind === 'gps'
          ? option('gps', true, 'Minha localização atual', 'Capturada pelo GPS', () => undefined)
          : null}
        {withPoint.map((a) =>
          option(
            a.id,
            source?.kind === 'address' && source.id === a.id,
            a.label ?? 'Endereço',
            formatAddressLine(a),
            () => {
              setPoint(a.location);
              setSource({ kind: 'address', id: a.id });
            },
          ),
        )}
        <Button
          label="Usar minha localização atual"
          variant="secondary"
          icon="Crosshair"
          fullWidth
          loading={locating}
          onPress={() => void locate()}
        />
        {notice ? <Banner tone="info" icon="Info" message={notice} /> : null}
      </View>
      <View style={{ gap: t.space[3] }}>
        <Text variant="bodySmStrong">Distância máxima</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space[2] }}>
          {SERVICE_RADIUS_OPTIONS_KM.map((km) => (
            <Chip
              key={km}
              label={`${km} km`}
              selected={radius === km}
              onPress={() => setRadius(km)}
            />
          ))}
        </View>
        <Text variant="caption" tone="secondary">
          Raios menores significam deslocamentos mais curtos; raios maiores, mais pedidos.
        </Text>
      </View>
    </StepScreen>
  );
}
