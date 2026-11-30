import { formatBRL, formatBRLRange } from '@ajeita/shared';
import { View } from 'react-native';
import { Text } from './Text';

export function PriceTag({
  cents,
  maxCents,
  label,
  size = 'md',
}: {
  cents: number;
  maxCents?: number;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const value = maxCents !== undefined ? formatBRLRange(cents, maxCents) : formatBRL(cents);
  return (
    <View style={{ alignItems: 'flex-end' }}>
      {label ? (
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
      ) : null}
      <Text variant={size === 'md' ? 'title2' : 'bodyStrong'} tabular>
        {value}
      </Text>
    </View>
  );
}
