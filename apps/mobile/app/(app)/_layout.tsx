import { lightTheme } from '@ajeita/tokens';
import { Stack } from 'expo-router';

export default function AppLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: lightTheme.colors.bg },
      }}
    />
  );
}
