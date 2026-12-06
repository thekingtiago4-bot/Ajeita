import { lightTheme } from '@ajeita/tokens';
import { Stack } from 'expo-router';
import { ModeProvider, useMode } from '@/features/mode/ModeProvider';
import { RealtimeProvider } from '@/features/realtime/RealtimeProvider';

function AppStack() {
  const { mode } = useMode();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: lightTheme.colors.bg },
      }}
    >
      <Stack.Protected guard={mode === 'client'}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={mode === 'pro'}>
        <Stack.Screen name="(pro)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function AppLayout() {
  return (
    <RealtimeProvider>
      <ModeProvider>
        <AppStack />
      </ModeProvider>
    </RealtimeProvider>
  );
}
