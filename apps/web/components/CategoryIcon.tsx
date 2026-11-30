import * as Icons from '@phosphor-icons/react/ssr';
import type { Icon } from '@phosphor-icons/react';

const registry = Icons as unknown as Record<string, Icon | undefined>;

export function CategoryIcon({ name, size = 24 }: { name: string; size?: number }) {
  const Cmp = registry[name] ?? Icons.Wrench;
  return <Cmp size={size} weight="regular" aria-hidden />;
}
