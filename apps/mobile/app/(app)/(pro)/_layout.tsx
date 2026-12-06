import { Tabs } from 'expo-router/js-tabs';
import { useConversationsAs } from '@/features/messaging/useMessaging';
import { tabOptions, useTabScreenOptions } from '@/ui';

export default function ProTabsLayout() {
  const { unread } = useConversationsAs('PROFESSIONAL');
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="agenda" options={tabOptions('Agenda', 'CalendarBlank')} />
      <Tabs.Screen name="opportunities" options={tabOptions('Pedidos', 'Lightning')} />
      <Tabs.Screen
        name="inbox"
        options={{
          ...tabOptions('Mensagens', 'ChatCircle'),
          tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        }}
      />
      <Tabs.Screen name="earnings" options={tabOptions('Ganhos', 'HandCoins')} />
      <Tabs.Screen name="workspace" options={tabOptions('Perfil', 'Briefcase')} />
    </Tabs>
  );
}
