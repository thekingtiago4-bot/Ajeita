import { Tabs } from 'expo-router/js-tabs';
import { tabOptions, useTabScreenOptions } from '@/ui';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="index" options={tabOptions('Início', 'House')} />
      <Tabs.Screen name="orders" options={tabOptions('Pedidos', 'ClipboardText')} />
      <Tabs.Screen name="messages" options={tabOptions('Mensagens', 'ChatCircle')} />
      <Tabs.Screen name="account" options={tabOptions('Perfil', 'User')} />
    </Tabs>
  );
}
