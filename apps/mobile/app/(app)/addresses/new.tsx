import { addressInputSchema, BR_STATES, formatCepInput, type LatLng } from '@ajeita/shared';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCreateAddress } from '@/features/addresses/useAddresses';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, BottomBar, Button, Chip, ScreenHeader, Text, TextField } from '@/ui';

type Field = 'zip' | 'street' | 'number' | 'complement' | 'district' | 'city' | 'state';
const LABELS = ['Casa', 'Trabalho', 'Outro'] as const;

const STATE_BY_NAME: Record<string, string> = {
  'São Paulo': 'SP',
  'Rio de Janeiro': 'RJ',
  'Minas Gerais': 'MG',
};

export default function NewAddressScreen() {
  const t = useTheme();
  const create = useCreateAddress();
  const [label, setLabel] = useState<(typeof LABELS)[number]>('Casa');
  const [form, setForm] = useState<Record<Field, string>>({
    zip: '',
    street: '',
    number: '',
    complement: '',
    district: '',
    city: '',
    state: '',
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [location, setLocation] = useState<LatLng | undefined>();
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const set = (k: Field) => (v: string) => {
    setForm((f) => ({
      ...f,
      [k]: k === 'zip' ? formatCepInput(v) : k === 'state' ? v.toUpperCase().slice(0, 2) : v,
    }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const locateMe = async () => {
    setLocating(true);
    setNotice(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== Location.PermissionStatus.GRANTED) {
        setNotice('Sem permissão de localização. Você pode digitar o endereço normalmente.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setLocation(point);
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: point.lat,
          longitude: point.lng,
        });
        if (place) {
          const region = place.region ?? '';
          const uf = region.length === 2 ? region.toUpperCase() : (STATE_BY_NAME[region] ?? '');
          setForm((f) => ({
            ...f,
            zip: place.postalCode ? formatCepInput(place.postalCode) : f.zip,
            street: place.street ?? f.street,
            number: place.streetNumber ?? f.number,
            district: place.district ?? place.subregion ?? f.district,
            city: place.city ?? f.city,
            state: (BR_STATES as readonly string[]).includes(uf) ? uf : f.state,
          }));
        }
        setNotice('Localização encontrada. Confira os dados e complete o número.');
      } catch {
        setNotice('Localização salva. Preencha o endereço para os profissionais.');
      }
    } catch {
      setNotice('Não conseguimos obter sua localização agora.');
    } finally {
      setLocating(false);
    }
  };

  const submit = () => {
    const parsed = addressInputSchema.safeParse({
      ...form,
      complement: form.complement || undefined,
      label,
      location,
    });
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as Field;
        next[key] ??=
          issue.message.startsWith('Invalid') || issue.message.startsWith('Too')
            ? 'Campo obrigatório.'
            : issue.message;
      }
      setErrors(next);
      return;
    }
    create.mutate(
      { ...form, complement: form.complement || undefined, label, location },
      { onSuccess: () => router.back() },
    );
  };

  const apiError =
    create.error instanceof ApiError
      ? create.error.message
      : create.error
        ? 'Não foi possível salvar.'
        : null;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      edges={['top', 'left', 'right']}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: t.size.screenGutter,
            gap: t.space[5],
            paddingBottom: t.space[8],
          }}
          keyboardShouldPersistTaps="handled"
        >
          <ScreenHeader title="Novo endereço" />
          <Button
            label={location ? 'Localização capturada' : 'Usar minha localização'}
            variant="secondary"
            icon={location ? 'Check' : 'Crosshair'}
            fullWidth
            loading={locating}
            onPress={() => void locateMe()}
          />
          {notice ? <Banner tone="info" icon="Info" message={notice} /> : null}

          <View style={{ gap: t.space[2] }}>
            <Text variant="bodySmStrong">Nome do endereço</Text>
            <View style={{ flexDirection: 'row', gap: t.space[2] }}>
              {LABELS.map((l) => (
                <Chip key={l} label={l} selected={label === l} onPress={() => setLabel(l)} />
              ))}
            </View>
          </View>

          <TextField
            label="CEP"
            value={form.zip}
            onChangeText={set('zip')}
            keyboardType="number-pad"
            placeholder="00000-000"
            error={errors.zip}
            autoComplete="postal-code"
          />
          <TextField
            label="Rua"
            value={form.street}
            onChangeText={set('street')}
            error={errors.street}
            autoComplete="street-address"
          />
          <View style={{ flexDirection: 'row', gap: t.space[3] }}>
            <View style={{ width: 110 }}>
              <TextField
                label="Número"
                value={form.number}
                onChangeText={set('number')}
                error={errors.number}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Complemento"
                value={form.complement}
                onChangeText={set('complement')}
                placeholder="Apto, bloco…"
              />
            </View>
          </View>
          <TextField
            label="Bairro"
            value={form.district}
            onChangeText={set('district')}
            error={errors.district}
          />
          <View style={{ flexDirection: 'row', gap: t.space[3] }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Cidade"
                value={form.city}
                onChangeText={set('city')}
                error={errors.city}
              />
            </View>
            <View style={{ width: 90 }}>
              <TextField
                label="UF"
                value={form.state}
                onChangeText={set('state')}
                autoCapitalize="characters"
                maxLength={2}
                error={errors.state}
              />
            </View>
          </View>
          {apiError ? <Banner tone="danger" icon="Warning" message={apiError} /> : null}
        </ScrollView>
        <BottomBar>
          <Button
            label="Salvar endereço"
            size="lg"
            fullWidth
            loading={create.isPending}
            onPress={submit}
          />
        </BottomBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
