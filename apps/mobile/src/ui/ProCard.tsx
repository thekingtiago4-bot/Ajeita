import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Card } from './Card';
import { Icon } from './Icon';
import { PriceTag } from './PriceTag';
import { RatingSummary } from './RatingSummary';
import { Text } from './Text';

export interface ProCardData {
  id: string;
  name: string;
  craft: string;
  avatarUrl?: string | null;
  verified: boolean;
  distanceKm: number;
  ratingSum: number;
  ratingCount: number;
  completedJobs: number;
  startingPriceCents: number;
  sponsored?: boolean;
}

export function ProCard({ pro, onPress }: { pro: ProCardData; onPress?: () => void }) {
  const t = useTheme();
  const distance = `${pro.distanceKm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
  return (
    <Card onPress={onPress} accessibilityLabel={`${pro.name}, ${pro.craft}, a ${distance}`}>
      <View style={{ flexDirection: 'row', gap: t.space[3] }}>
        <Avatar name={pro.name} uri={pro.avatarUrl} verified={pro.verified} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space[1] }}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {pro.name}
            </Text>
            {pro.verified ? (
              <Icon name="SealCheck" size={16} weight="fill" color={t.colors.primary} />
            ) : null}
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Text variant="bodySm" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {pro.craft}
            </Text>
            {/* Distance never truncates: it is the key decision info on a card. */}
            <Text variant="bodySm" tone="secondary" numberOfLines={1} style={{ flexShrink: 0 }}>
              {`\u00A0· ${distance}`}
            </Text>
          </View>
          <RatingSummary
            ratingSum={pro.ratingSum}
            ratingCount={pro.ratingCount}
            completedJobs={pro.completedJobs}
          />
          {pro.sponsored ? (
            <View style={{ marginTop: t.space[1] }}>
              <Badge label="Patrocinado" />
            </View>
          ) : null}
        </View>
        <PriceTag cents={pro.startingPriceCents} label="a partir de" size="sm" />
      </View>
    </Card>
  );
}
