import { useEffect, useState } from 'react';
import { Animated, type DimensionValue, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Icon, type IconProps } from './Icon';
import { Text } from './Text';

export function EmptyState({
  icon = 'MagnifyingGlass',
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon?: IconProps['name'];
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: t.space[3],
        paddingVertical: t.space[8],
        paddingHorizontal: t.space[6],
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: t.colors.surfaceMuted,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={28} color={t.colors.textSecondary} />
      </View>
      <Text variant="title3" align="center">
        {title}
      </Text>
      {body ? (
        <Text variant="bodySm" tone="secondary" align="center">
          {body}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} variant="secondary" onPress={onAction} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon="Warning"
      title="Não deu certo"
      body={message ?? 'Verifique sua conexão e tente de novo.'}
      actionLabel={onRetry ? 'Tentar de novo' : undefined}
      onAction={onRetry}
    />
  );
}

/** Pulsing placeholder; prefer skeletons over central spinners (DESIGN_SYSTEM §7). */
export function Skeleton({
  width = '100%',
  height = 16,
  radius,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}) {
  const t = useTheme();
  const [opacity] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      accessibilityLabel="Carregando"
      style={{
        width,
        height,
        borderRadius: radius ?? t.radius.xs,
        backgroundColor: t.colors.border,
        opacity,
      }}
    />
  );
}
