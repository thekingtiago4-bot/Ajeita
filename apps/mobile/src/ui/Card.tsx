import { Pressable, type StyleProp, View, type ViewStyle } from 'react-native';
import { type ReactNode } from 'react';
import { useTheme } from '@/theme/ThemeProvider';

export interface CardProps {
  children: ReactNode;
  variant?: 'raised' | 'flat';
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = 'raised',
  padded = true,
  onPress,
  accessibilityLabel,
  style,
}: CardProps) {
  const t = useTheme();
  const base: ViewStyle = {
    backgroundColor: variant === 'raised' ? t.colors.surface : t.colors.surfaceMuted,
    borderRadius: t.radius.lg,
    borderWidth: variant === 'raised' ? 1 : 0,
    borderColor: t.colors.border,
    padding: padded ? t.space[4] : 0,
    ...(variant === 'raised' ? t.elevation.raised : {}),
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, { transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}
    >
      {children}
    </Pressable>
  );
}
