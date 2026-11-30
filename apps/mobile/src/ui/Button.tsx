import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  loading?: boolean;
  icon?: IconProps['name'];
  iconPosition?: 'leading' | 'trailing';
  fullWidth?: boolean;
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  icon,
  iconPosition = 'leading',
  fullWidth,
  ...rest
}: ButtonProps) {
  const t = useTheme();
  const isDisabled = disabled || loading;
  const palette = {
    primary: {
      bg: t.colors.primary,
      pressed: t.colors.primaryPressed,
      fg: t.colors.onPrimary,
      border: 'transparent',
    },
    secondary: {
      bg: t.colors.surface,
      pressed: t.colors.surfaceMuted,
      fg: t.colors.text,
      border: t.colors.borderStrong,
    },
    ghost: {
      bg: 'transparent',
      pressed: t.colors.surfaceMuted,
      fg: t.colors.primary,
      border: 'transparent',
    },
    danger: {
      bg: t.colors.danger,
      pressed: t.colors.danger,
      fg: t.colors.onPrimary,
      border: 'transparent',
    },
  }[variant];

  const iconEl = icon ? (
    <Icon name={icon} size={t.size.iconSm} color={palette.fg} weight="bold" />
  ) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size === 'lg' ? t.size.buttonLg : t.size.buttonMd,
          paddingHorizontal: t.space[size === 'lg' ? 6 : 5],
          borderRadius: t.radius.md,
          backgroundColor: pressed ? palette.pressed : palette.bg,
          borderColor: palette.border,
          opacity: isDisabled && !loading ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        fullWidth ? styles.full : styles.hug,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <View style={[styles.row, { gap: t.space[2] }]}>
          {iconPosition === 'leading' && iconEl}
          <Text variant="bodyStrong" style={{ color: palette.fg }}>
            {label}
          </Text>
          {iconPosition === 'trailing' && iconEl}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center' },
  full: { alignSelf: 'stretch' },
  hug: { alignSelf: 'flex-start' },
});
