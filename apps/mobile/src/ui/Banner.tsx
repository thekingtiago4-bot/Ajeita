import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from './Icon';
import { Text } from './Text';

/** Inline message, e.g. the escrow reassurance strip used on the landing page. */
export function Banner({
  tone = 'brand',
  icon = 'LockKey',
  message,
}: {
  tone?: 'brand' | 'danger' | 'warning' | 'info';
  icon?: IconProps['name'];
  message: string;
}) {
  const t = useTheme();
  const [bg, fg] = {
    brand: [t.colors.primarySubtle, t.colors.primary],
    danger: [t.colors.dangerSubtle, t.colors.danger],
    warning: [t.colors.warningSubtle, t.colors.warning],
    info: [t.colors.infoSubtle, t.colors.info],
  }[tone] as [string, string];
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={{
        flexDirection: 'row',
        gap: t.space[2],
        alignItems: 'flex-start',
        backgroundColor: bg,
        borderRadius: t.radius.md,
        paddingVertical: t.space[3],
        paddingHorizontal: t.space[4],
      }}
    >
      <Icon name={icon} size={18} color={fg} />
      <Text variant="bodySm" style={{ color: fg, flex: 1 }}>
        {message}
      </Text>
    </View>
  );
}
