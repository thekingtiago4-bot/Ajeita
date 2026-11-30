import { useState } from 'react';
import { Platform, TextInput, type TextInputProps, type TextStyle, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/** Web previews: inputs have an intrinsic min width; let them shrink inside flex rows. */
export const webNoOutline: TextStyle | null = Platform.OS === 'web' ? { minWidth: 0 } : null;

export interface TextFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  prefix?: string;
}

export function TextField({
  label,
  hint,
  error,
  prefix,
  style,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? t.colors.danger : focused ? t.colors.primary : t.colors.borderStrong;
  return (
    <View style={{ gap: t.space[2] }}>
      <Text variant="bodySmStrong">{label}</Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: t.size.buttonLg,
          borderWidth: focused || error ? 2 : 1.5,
          borderColor,
          borderRadius: t.radius.md,
          backgroundColor: t.colors.surface,
          paddingHorizontal: t.space[4],
          gap: t.space[2],
        }}
      >
        {prefix ? (
          <Text variant="body" tone="secondary">
            {prefix}
          </Text>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor={t.colors.textDisabled}
          selectionColor={t.colors.primary}
          maxFontSizeMultiplier={1.3}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            t.text.body,
            { flex: 1, minWidth: 0, color: t.colors.text, paddingVertical: t.space[3] },
            webNoOutline,
            style,
          ]}
          {...rest}
        />
      </View>
      {error ? (
        <Text variant="bodySm" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="bodySm" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
