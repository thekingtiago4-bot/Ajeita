import { type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from './Icon';
import { Text } from './Text';

export function ListItem({
  title,
  subtitle,
  icon,
  leading,
  trailing,
  onPress,
}: {
  title: string;
  subtitle?: string;
  icon?: IconProps['name'];
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.space[3],
        minHeight: 56,
        paddingVertical: t.space[3],
        backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
      })}
    >
      {leading ??
        (icon ? (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: t.radius.sm,
              backgroundColor: t.colors.surfaceMuted,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={icon} color={t.colors.primary} />
          </View>
        ) : null)}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {subtitle ? (
          <Text variant="bodySm" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ??
        (onPress ? <Icon name="CaretRight" size={18} color={t.colors.textSecondary} /> : null)}
    </Pressable>
  );
}
