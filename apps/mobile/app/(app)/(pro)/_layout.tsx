import { Tabs } from 'expo-router/js-tabs';
import { tabOptions, useTabScreenOptions } from '@/ui';

export default function ProTabsLayout() {
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="agenda" options={tabOptions('Agenda', 'CalendarBlank')} />
      <Tabs.Screen name="opportunities" options={tabOptions('Pedidos', 'Lightning')} />
      <Tabs.Screen name="inbox" options={tabOptions('Mensagens', 'ChatCircle')} />
      <Tabs.Screen name="earnings" options={tabOptions('Ganhos', 'HandCoins')} />
      <Tabs.Screen name="workspace" options={tabOptions('Perfil', 'Briefcase')} />
    </Tabs>
  );
}
