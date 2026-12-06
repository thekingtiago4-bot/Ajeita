import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';

export const DEMO_STRIP_HEIGHT = 22;

/** Always-visible strip on the public demo (fictional data, no charges). Sits above the app, never over it. */
export function DemoRibbon() {
  const t = useTheme();
  return (
    <View
      accessibilityRole="text"
      style={{
        height: DEMO_STRIP_HEIGHT,
        backgroundColor: t.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        variant="caption"
        style={{ fontFamily: t.fontFamily.bodySemibold, color: t.colors.text }}
      >
        Demonstração · dados fictícios · nenhuma cobrança real
      </Text>
    </View>
  );
}
