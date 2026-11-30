import { type OnboardingStepKey } from '@ajeita/shared';
import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import { useMode } from '@/features/mode/ModeProvider';
import { useProProfile, useSubmitPro } from '@/features/pro/usePro';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import {
  Banner,
  BottomBar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  type IconProps,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/ui';

const STEPS: Record<OnboardingStepKey, { title: string; icon: IconProps['name']; href: Href }> = {
  identity: { title: 'Seus dados', icon: 'User', href: '/become-pro/identity' },
  services: { title: 'Serviços que você faz', icon: 'Wrench', href: '/become-pro/services' },
  area: { title: 'Onde você atende', icon: 'MapPin', href: '/become-pro/area' },
  documents: { title: 'Documentos e selfie', icon: 'ShieldCheck', href: '/become-pro/documents' },
};

export default function OnboardingHub() {
  const t = useTheme();
  const { data: profile, isPending, isError, refetch } = useProProfile();
  const submit = useSubmitPro();
  const { canUsePro, setMode } = useMode();
  const { refreshMe } = useAuth();

  // Approval grants the PROFESSIONAL role server-side; reload /me so pro mode unlocks.
  useEffect(() => {
    if (profile?.status === 'APPROVED' && !canUsePro) void refreshMe();
  }, [profile?.status, canUsePro, refreshMe]);

  if (isPending) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: t.colors.bg,
          padding: t.size.screenGutter,
          gap: t.space[3],
        }}
      >
        <Skeleton height={28} width="60%" />
        <Skeleton height={72} radius={t.radius.lg} />
        <Skeleton height={72} radius={t.radius.lg} />
      </SafeAreaView>
    );
  }
  if (isError || !profile) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: t.size.screenGutter }}
      >
        <ScreenHeader />
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <EmptyState
            title="Cadastro não encontrado"
            actionLabel="Começar"
            onAction={() => router.replace('/become-pro')}
          />
        )}
      </SafeAreaView>
    );
  }

  const done = profile.checklist.filter((s) => s.done).length;
  const total = profile.checklist.length;
  const editable = profile.status === 'DRAFT' || profile.status === 'REJECTED';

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
        <ScreenHeader onBack={() => router.replace('/account')} />

        {profile.status === 'PENDING_REVIEW' ? (
          <StatusCard
            icon="Timer"
            title="Cadastro em análise"
            body="Nossa equipe confere seus documentos em até 2 dias úteis. Avisaremos por aqui."
          />
        ) : profile.status === 'APPROVED' ? (
          <StatusCard
            icon="SealCheck"
            title="Cadastro aprovado"
            body="Pronto! Defina seus horários e pacotes e comece a receber pedidos."
            success
          />
        ) : profile.status === 'SUSPENDED' ? (
          <StatusCard
            icon="Warning"
            title="Cadastro suspenso"
            body="Fale com o suporte para entender o motivo."
          />
        ) : (
          <View style={{ gap: t.space[3] }}>
            <Text variant="title1">Seu cadastro profissional</Text>
            <View style={{ gap: t.space[2] }}>
              <Text variant="bodySm" tone="secondary">
                {done} de {total} etapas concluídas
              </Text>
              <View
                style={{
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: t.colors.border,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${(done / total) * 100}%`,
                    height: 8,
                    backgroundColor: t.colors.primary,
                  }}
                />
              </View>
            </View>
          </View>
        )}

        {profile.status === 'REJECTED' && profile.rejectionReason ? (
          <Banner
            tone="warning"
            icon="Warning"
            message={`Precisamos de um ajuste: ${profile.rejectionReason}`}
          />
        ) : null}

        <Card padded={false}>
          {profile.checklist.map((s, i) => {
            const step = STEPS[s.key];
            return (
              <Pressable
                key={s.key}
                accessibilityRole="button"
                accessibilityLabel={`${step.title}: ${s.done ? 'concluído' : 'pendente'}`}
                disabled={!editable}
                onPress={() => router.push(step.href)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: t.space[3],
                  padding: t.space[4],
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: t.colors.border,
                  backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
                })}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: s.done ? t.colors.primary : t.colors.surfaceMuted,
                  }}
                >
                  <Icon
                    name={s.done ? 'Check' : step.icon}
                    size={20}
                    weight={s.done ? 'bold' : 'regular'}
                    color={s.done ? t.colors.onPrimary : t.colors.textSecondary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{step.title}</Text>
                  <Text variant="bodySm" tone={s.done ? 'success' : 'secondary'}>
                    {s.done ? 'Concluído' : `Falta: ${s.missing.join(', ')}`}
                  </Text>
                </View>
                {editable ? (
                  <Icon name="CaretRight" size={18} color={t.colors.textSecondary} />
                ) : null}
              </Pressable>
            );
          })}
        </Card>

        {submit.error ? (
          <Banner
            tone="danger"
            icon="Warning"
            message={
              submit.error instanceof ApiError
                ? submit.error.message
                : 'Não foi possível enviar agora.'
            }
          />
        ) : null}
      </ScrollView>
      {editable ? (
        <BottomBar>
          <Button
            fullWidth
            label="Enviar para análise"
            size="lg"
            disabled={done < total}
            loading={submit.isPending}
            onPress={() => submit.mutate(undefined)}
          />
          {done < total ? (
            <Text variant="caption" tone="secondary" align="center">
              Conclua todas as etapas para enviar.
            </Text>
          ) : null}
        </BottomBar>
      ) : profile.status === 'APPROVED' ? (
        <BottomBar>
          <Button
            fullWidth
            label="Ir para o modo profissional"
            size="lg"
            icon="Briefcase"
            disabled={!canUsePro}
            onPress={() => {
              setMode('pro');
              router.replace('/agenda');
            }}
          />
        </BottomBar>
      ) : null}
    </SafeAreaView>
  );
}

function StatusCard({
  icon,
  title,
  body,
  success,
}: {
  icon: IconProps['name'];
  title: string;
  body: string;
  success?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: t.space[3], paddingVertical: t.space[4] }}>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: success ? t.colors.primarySubtle : t.colors.accentSubtle,
        }}
      >
        <Icon
          name={icon}
          size={36}
          weight="fill"
          color={success ? t.colors.primary : t.colors.warning}
        />
      </View>
      <Text variant="title1" align="center">
        {title}
      </Text>
      <Text tone="secondary" align="center">
        {body}
      </Text>
    </View>
  );
}
