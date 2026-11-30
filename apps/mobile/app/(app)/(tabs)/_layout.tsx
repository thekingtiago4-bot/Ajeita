import { Tabs } from 'expo-router/js-tabs';
import { type ColorValue } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconProps } from '@/ui';

const tab = (title: string, icon: IconProps['name']) => ({
  title,
  tabBarAccessibilityLabel: title,
  tabBarIcon: ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <Icon
      name={icon}
      color={typeof color === 'string' ? color : undefined}
      weight={focused ? 'fill' : 'regular'}
    />
  ),
});

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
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
        sceneStyle: { backgroundColor: t.colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Início', 'House')} />
      <Tabs.Screen name="orders" options={tab('Pedidos', 'ClipboardText')} />
      <Tabs.Screen name="messages" options={tab('Mensagens', 'ChatCircle')} />
      <Tabs.Screen name="account" options={tab('Perfil', 'User')} />
    </Tabs>
  );
}
