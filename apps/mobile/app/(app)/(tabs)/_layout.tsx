import { Tabs } from 'expo-router/js-tabs';
import { useConversationsAs } from '@/features/messaging/useMessaging';
import { tabOptions, useTabScreenOptions } from '@/ui';

export default function TabsLayout() {
  const { unread } = useConversationsAs('CLIENT');
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="index" options={tabOptions('Início', 'House')} />
      <Tabs.Screen name="orders" options={tabOptions('Pedidos', 'ClipboardText')} />
      <Tabs.Screen
        name="messages"
        options={{
          ...tabOptions('Mensagens', 'ChatCircle'),
          tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        }}
      />
      <Tabs.Screen name="account" options={tabOptions('Perfil', 'User')} />
    </Tabs>
  );
}
