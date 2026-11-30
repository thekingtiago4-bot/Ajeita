import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from './Icon';
import { Text } from './Text';

export type BadgeTone = 'brand' | 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: IconProps['name'];
}) {
  const t = useTheme();
  const c = {
    brand: [t.colors.primarySubtle, t.colors.primary],
    neutral: [t.colors.surfaceMuted, t.colors.textSecondary],
    success: [t.colors.successSubtle, t.colors.success],
    warning: [t.colors.warningSubtle, t.colors.warning],
    danger: [t.colors.dangerSubtle, t.colors.danger],
    info: [t.colors.infoSubtle, t.colors.info],
  }[tone] as [string, string];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: t.space[2],
        paddingVertical: 2,
        borderRadius: t.radius.xs,
        backgroundColor: c[0],
      }}
    >
      {icon ? <Icon name={icon} size={14} color={c[1]} weight="fill" /> : null}
      <Text variant="caption" style={{ color: c[1], fontFamily: t.fontFamily.bodySemibold }}>
        {label}
      </Text>
    </View>
  );
}
