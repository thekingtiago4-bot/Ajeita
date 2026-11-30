import { bayesianRating, formatRating } from '@ajeita/shared';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { Text } from './Text';

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;

/** "★ 4,8 · 132 avaliações · 310 serviços" (PRODUCT §4.7). */
export function RatingSummary({
  ratingSum,
  ratingCount,
  completedJobs,
  compact = false,
}: {
  ratingSum: number;
  ratingCount: number;
  completedJobs?: number;
  compact?: boolean;
}) {
  const t = useTheme();
  const hasReviews = ratingCount > 0;
  const parts = [
    hasReviews ? plural(ratingCount, 'avaliação', 'avaliações') : 'Novo no Ajeita',
    !compact && completedJobs !== undefined ? plural(completedJobs, 'serviço', 'serviços') : null,
  ].filter(Boolean);
  if (!hasReviews) {
    return (
      <Text variant="bodySm" tone="brand">
        Novo no Ajeita
      </Text>
    );
  }
  return (
    <Text
      variant="bodySm"
      tone="secondary"
      accessibilityLabel={`Nota ${formatRating(bayesianRating(ratingSum, ratingCount))}, ${parts.join(', ')}`}
    >
      <Icon name="Star" size={13} weight="fill" color={t.colors.accent} />{' '}
      <Text variant="bodySmStrong" tabular>
        {formatRating(bayesianRating(ratingSum, ratingCount))}
      </Text>
      {` · ${parts.join(' · ')}`}
    </Text>
  );
}
