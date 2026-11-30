import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/** Provisional wordmark (DESIGN_SYSTEM §1): "ajeita" with an ochre diamond over the "i". */
export function Wordmark({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const t = useTheme();
  const color = inverse ? t.colors.textInverse : t.colors.primary;
  const style = {
    fontFamily: t.fontFamily.display,
    fontSize: size,
    lineHeight: size * 1.15,
    letterSpacing: -size * 0.04,
    color,
  };
  const dot = size * 0.26;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Ajeita"
      style={{ flexDirection: 'row', alignItems: 'flex-end' }}
    >
      <Text style={style}>aje</Text>
      <View>
        <Text style={style}>ı</Text>
        <View
          style={{
            position: 'absolute',
            top: size * 0.04,
            left: 0,
            right: 0,
            alignItems: 'center',
          }}
        >
          <Svg width={dot} height={dot} viewBox="0 0 10 10">
            <Rect
              x={1.5}
              y={1.5}
              width={7}
              height={7}
              rx={1.2}
              transform="rotate(45 5 5)"
              fill={t.colors.accent}
            />
          </Svg>
        </View>
      </View>
      <Text style={style}>ta</Text>
    </View>
  );
}
