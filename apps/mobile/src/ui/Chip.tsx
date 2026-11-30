import { Pressable } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export function Chip({
  label,
  selected = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: t.space[4],
        borderRadius: t.radius.pill,
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: selected ? t.colors.primary : t.colors.borderStrong,
        backgroundColor: selected
          ? t.colors.primarySubtle
          : pressed
            ? t.colors.surfaceMuted
            : t.colors.surface,
      })}
    >
      <Text variant="bodySmStrong" tone={selected ? 'brand' : 'primary'}>
        {label}
      </Text>
    </Pressable>
  );
}
