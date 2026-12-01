import { type ComponentProps } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Badge, Card, Icon, Text } from '@/ui';

/** Summary card for a request or booking in order lists. */
export function OrderCard({
  icon,
  title,
  subtitle,
  badge,
  right,
  onPress,
}: {
  icon: string;
  title: string;
  subtitle: string;
  badge: { label: string; tone: ComponentProps<typeof Badge>['tone'] };
  right?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Card onPress={onPress} accessibilityLabel={`${title}, ${badge.label}`}>
      <View style={{ flexDirection: 'row', gap: t.space[3], alignItems: 'flex-start' }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: t.radius.sm,
            backgroundColor: t.colors.primarySubtle,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={20} color={t.colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
          </Text>
          <Text variant="bodySm" tone="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
        {right ? (
          <Text variant="bodyStrong" tabular>
            {right}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
