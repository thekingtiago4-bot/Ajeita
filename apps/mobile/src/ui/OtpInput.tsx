import { type ComponentRef, useRef } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

const LENGTH = 6;

/**
 * One hidden TextInput behind six visual boxes: keeps Android SMS autofill
 * (autoComplete="sms-otp") and paste working, which per-box inputs break.
 */
export function OtpInput({
  value,
  onChange,
  error = false,
  autoFocus = true,
}: {
  value: string;
  onChange: (code: string) => void;
  error?: boolean;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const digits = value.split('');
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Código de verificação">
      <View style={{ flexDirection: 'row', gap: t.space[2], justifyContent: 'space-between' }}>
        {Array.from({ length: LENGTH }, (_, i) => {
          const active = i === Math.min(value.length, LENGTH - 1);
          return (
            <View
              key={i}
              style={{
                flex: 1,
                maxWidth: 56,
                aspectRatio: 0.85,
                borderRadius: t.radius.md,
                borderWidth: active || error ? 2 : 1.5,
                borderColor: error
                  ? t.colors.danger
                  : active
                    ? t.colors.primary
                    : t.colors.borderStrong,
                backgroundColor: t.colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="title1" tabular>
                {digits[i] ?? ''}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        testID="otp-input"
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, LENGTH))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        autoFocus={autoFocus}
        maxLength={LENGTH}
        caretHidden
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
      />
    </Pressable>
  );
}
