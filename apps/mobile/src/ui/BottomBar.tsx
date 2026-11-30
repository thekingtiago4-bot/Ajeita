import { type ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';

/** Sticky footer for the primary action of a screen. */
export function BottomBar({ children, row = false }: { children: ReactNode; row?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingHorizontal: t.size.screenGutter,
        paddingTop: t.space[3],
        paddingBottom: Math.max(insets.bottom, t.space[3]),
        backgroundColor: t.colors.surface,
        borderTopWidth: 1,
        borderTopColor: t.colors.border,
        flexDirection: row ? 'row' : 'column',
        alignItems: row ? 'center' : 'stretch',
        gap: t.space[row ? 4 : 2],
      }}
    >
      {children}
    </View>
  );
}
