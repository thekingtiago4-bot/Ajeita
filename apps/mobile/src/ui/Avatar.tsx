import { Image, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

export function Avatar({
  name,
  uri,
  size = 'md',
  verified = false,
}: {
  name: string;
  uri?: string | null;
  size?: 'sm' | 'md' | 'lg';
  verified?: boolean;
}) {
  const t = useTheme();
  const px = { sm: t.size.avatarSm, md: t.size.avatarMd, lg: t.size.avatarLg }[size];
  return (
    <View
      accessibilityLabel={verified ? `${name}, verificado` : name}
      style={{
        width: px + 6,
        height: px + 6,
        borderRadius: (px + 6) / 2,
        borderWidth: 2,
        borderColor: verified ? t.colors.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: px, height: px, borderRadius: px / 2 }} />
      ) : (
        <View
          style={{
            width: px,
            height: px,
            borderRadius: px / 2,
            backgroundColor: t.colors.primarySubtle,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant={size === 'lg' ? 'title2' : 'bodySmStrong'} tone="brand">
            {initials(name)}
          </Text>
        </View>
      )}
    </View>
  );
}
