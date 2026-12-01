import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/**
 * Tab screens stay mounted when switching tabs, so "refetch on mount" never fires again.
 * Refetch whenever the screen regains focus — unless it mounted less than a second ago
 * (the mount fetch is already in flight). Using elapsed time instead of "skip the first focus"
 * matters: after a mode switch the first focus can arrive late, and skipping it left the
 * professional's agenda stale (found by the two-user end-to-end test).
 */
export function useRefetchOnFocus(...refetchers: Array<() => unknown>): void {
  const [mountedAt] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      if (Date.now() - mountedAt < 1000) return;
      for (const r of refetchers) void r();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch functions are stable per query
    }, [mountedAt]),
  );
}
