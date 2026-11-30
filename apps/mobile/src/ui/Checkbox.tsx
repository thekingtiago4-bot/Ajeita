import { type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';

export function Checkbox({
  checked,
  onChange,
  children,
  accessibilityLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  accessibilityLabel: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel}
      onPress={() => onChange(!checked)}
      style={{
        flexDirection: 'row',
        gap: t.space[3],
        alignItems: 'flex-start',
        minHeight: 44,
        paddingVertical: t.space[1],
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: t.radius.xs,
          borderWidth: 2,
          borderColor: checked ? t.colors.primary : t.colors.borderStrong,
          backgroundColor: checked ? t.colors.primary : t.colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 1,
        }}
      >
        {checked ? <Icon name="Check" size={16} weight="bold" color={t.colors.onPrimary} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}
