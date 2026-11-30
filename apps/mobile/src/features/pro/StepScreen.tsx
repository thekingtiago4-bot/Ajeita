import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@/lib/api-client';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner, BottomBar, Button, ScreenHeader, Text } from '@/ui';

/** Shared frame for onboarding steps: header, title, scrollable body, sticky save button. */
export function StepScreen({
  step,
  title,
  subtitle,
  children,
  saveLabel = 'Salvar e continuar',
  canSave,
  saving,
  error,
  onSave,
}: {
  step: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  saveLabel?: string;
  canSave: boolean;
  saving: boolean;
  error: unknown;
  onSave: () => void;
}) {
  const t = useTheme();
  const message =
    error instanceof ApiError
      ? error.message
      : error
        ? 'Não foi possível salvar. Tente de novo.'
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
          <ScreenHeader />
          <View style={{ gap: t.space[2] }}>
            <Text variant="overline" tone="brand">
              {step}
            </Text>
            <Text variant="title1">{title}</Text>
            {subtitle ? <Text tone="secondary">{subtitle}</Text> : null}
          </View>
          {children}
          {message ? <Banner tone="danger" icon="Warning" message={message} /> : null}
        </ScrollView>
        <BottomBar>
          <Button
            fullWidth
            label={saveLabel}
            size="lg"
            disabled={!canSave}
            loading={saving}
            onPress={onSave}
          />
        </BottomBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
