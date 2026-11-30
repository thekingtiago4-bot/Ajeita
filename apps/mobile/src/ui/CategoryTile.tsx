import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { Text } from './Text';

export function CategoryTile({
  name,
  icon,
  onPress,
}: {
  name: string;
  icon: string;
  onPress?: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: 'center',
        gap: t.space[2],
        opacity: pressed ? 0.7 : 1,
        flex: 1,
      })}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: t.radius.lg,
          backgroundColor: t.colors.surface,
          borderWidth: 1,
          borderColor: t.colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={28} color={t.colors.primary} />
      </View>
      <Text
        variant="caption"
        align="center"
        numberOfLines={2}
        style={{ fontFamily: t.fontFamily.bodyMedium }}
      >
        {name}
      </Text>
    </Pressable>
  );
}
