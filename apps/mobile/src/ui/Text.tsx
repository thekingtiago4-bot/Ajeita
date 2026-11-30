import { type TextVariant } from '@ajeita/tokens';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';

export type TextTone =
  'primary' | 'secondary' | 'disabled' | 'inverse' | 'brand' | 'danger' | 'success';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
  tabular?: boolean;
}

export function Text({
  variant = 'body',
  tone = 'primary',
  align,
  tabular,
  style,
  ...rest
}: TextProps) {
  const t = useTheme();
  const color = {
    primary: t.colors.text,
    secondary: t.colors.textSecondary,
    disabled: t.colors.textDisabled,
    inverse: t.colors.textInverse,
    brand: t.colors.primary,
    danger: t.colors.danger,
    success: t.colors.success,
  }[tone];
  const isHeading = variant === 'display' || variant.startsWith('title');
  return (
    <RNText
      maxFontSizeMultiplier={1.3}
      accessibilityRole={isHeading ? 'header' : undefined}
      style={[
        t.text[variant],
        { color },
        align ? { textAlign: align } : null,
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
      {...rest}
    />
  );
}
