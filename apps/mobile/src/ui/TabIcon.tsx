import { type ColorValue } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from './Icon';

/** Tab bar options helper shared by client and pro tab layouts. */
export function tabOptions(title: string, icon: IconProps['name']) {
  return {
    title,
    tabBarAccessibilityLabel: title,
    tabBarIcon: ({ color, focused }: { color: ColorValue; focused: boolean }) => (
      <Icon
        name={icon}
        color={typeof color === 'string' ? color : undefined}
        weight={focused ? 'fill' : 'regular'}
      />
    ),
  };
}

export function useTabScreenOptions() {
  const t = useTheme();
  return {
    headerShown: false,
    tabBarActiveTintColor: t.colors.primary,
    tabBarInactiveTintColor: t.colors.textSecondary,
    tabBarLabelStyle: { fontFamily: t.fontFamily.bodyMedium, fontSize: 12 },
    tabBarStyle: {
      backgroundColor: t.colors.surface,
      borderTopColor: t.colors.border,
      height: 64,
      paddingTop: 6,
    },
    tabBarBadgeStyle: {
      backgroundColor: t.colors.primary,
      color: t.colors.onPrimary,
      fontFamily: t.fontFamily.bodySemibold,
      fontSize: 11,
    },
    sceneStyle: { backgroundColor: t.colors.bg },
  };
}
