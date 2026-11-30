import { type KycDocumentKind } from '@ajeita/shared';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useProProfile, useUploadDocument } from '@/features/pro/usePro';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, Banner, Button, Card, Icon, type IconProps, ScreenHeader, Text } from '@/ui';

const ITEMS: Array<{
  kind: KycDocumentKind;
  title: string;
  body: string;
  icon: IconProps['name'];
  camera: 'front' | 'back';
}> = [
  {
    kind: 'DOCUMENT',
    title: 'RG ou CNH',
    body: 'Foto da frente do documento, sem reflexo e com todos os cantos visíveis.',
    icon: 'FileText',
    camera: 'back',
  },
  {
    kind: 'SELFIE',
    title: 'Selfie',
    body: 'Rosto inteiro, boa luz, sem boné nem óculos escuros.',
    icon: 'User',
    camera: 'front',
  },
  {
    kind: 'BACKGROUND_CHECK',
    title: 'Certidão de antecedentes',
    body: 'Emitida gratuitamente no site da Polícia Federal ou do seu estado. Pode ser foto ou print.',
    icon: 'ShieldCheck',
    camera: 'back',
  },
];

export default function DocumentsStep() {
  const t = useTheme();
  const { data: profile } = useProProfile();
  const upload = useUploadDocument();
  const [busy, setBusy] = useState<KycDocumentKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsBackground = profile?.categories.some((c) => c.requiresBackgroundCheck) ?? false;
  const items = ITEMS.filter((i) => i.kind !== 'BACKGROUND_CHECK' || needsBackground);

  const pick = async (
    kind: KycDocumentKind,
    from: 'camera' | 'library',
    cameraType: 'front' | 'back',
  ) => {
    setError(null);
    const perm =
      from === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(
        from === 'camera'
          ? 'Permita o uso da câmera para continuar.'
          : 'Permita o acesso às fotos para continuar.',
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: false,
      exif: false,
      cameraType:
        cameraType === 'front' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
    };
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    setBusy(kind);
    upload.mutate(
      { kind, uri: asset.uri, mimeType: asset.mimeType },
      {
        onError: (e) =>
          setError(e instanceof ApiError ? e.message : 'Não foi possível enviar. Tente de novo.'),
        onSettled: () => setBusy(null),
      },
    );
  };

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
        <View style={{ gap: t.space[2] }}>
          <Text variant="overline" tone="brand">
            Etapa 4 de 4
          </Text>
          <Text variant="title1">Documentos e selfie</Text>
          <Text tone="secondary">
            Só a nossa equipe de verificação vê esses arquivos. Eles nunca aparecem para clientes.
          </Text>
        </View>
        {error ? <Banner tone="danger" icon="Warning" message={error} /> : null}
        {items.map((item) => {
          const sent = profile?.documents[item.kind] ?? false;
          return (
            <Card key={item.kind}>
              <View style={{ gap: t.space[3] }}>
                <View style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'flex-start' }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: t.radius.sm,
                      backgroundColor: sent ? t.colors.primary : t.colors.surfaceMuted,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon
                      name={sent ? 'Check' : item.icon}
                      weight={sent ? 'bold' : 'regular'}
                      color={sent ? t.colors.onPrimary : t.colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', gap: t.space[2], alignItems: 'center' }}>
                      <Text variant="bodyStrong">{item.title}</Text>
                      {sent ? <Badge label="Enviado" tone="success" /> : null}
                    </View>
                    <Text variant="bodySm" tone="secondary">
                      {item.body}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: t.space[2] }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={sent ? 'Refazer' : item.kind === 'SELFIE' ? 'Tirar selfie' : 'Câmera'}
                      variant={sent ? 'secondary' : 'primary'}
                      fullWidth
                      loading={busy === item.kind}
                      disabled={busy !== null && busy !== item.kind}
                      onPress={() => void pick(item.kind, 'camera', item.camera)}
                    />
                  </View>
                  {item.kind !== 'SELFIE' ? (
                    <View style={{ flex: 1 }}>
                      <Button
                        label="Galeria"
                        variant="secondary"
                        fullWidth
                        disabled={busy !== null}
                        onPress={() => void pick(item.kind, 'library', item.camera)}
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        })}
        <Banner
          tone="brand"
          icon="LockKey"
          message="Arquivos guardados com acesso restrito e registrado. Você pode pedir a exclusão a qualquer momento (LGPD)."
        />
      </ScrollView>
    </SafeAreaView>
  );
}
