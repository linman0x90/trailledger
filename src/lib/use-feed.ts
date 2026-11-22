import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { FEED_PAGE_SIZE, fetchFeed, setThanks, type FeedItem } from './community';
import { errorMessage } from './error-message';

/**
 * Community activity, newest first. Refreshes when the screen comes into
 * focus; `loadMore` pages back in time. Thanks update instantly and roll back
 * if the server refuses.
 */
export function useFeed(trailId?: string) {
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [fetchedAt, setFetchedAt] = useState(0);
  const loadingMore = useRef(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const page = await fetchFeed({ trailId });
      setItems(page);
      setHasMore(page.length === FEED_PAGE_SIZE);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not load recent activity.'));
      setItems((current) => current ?? []);
    } finally {
      setFetchedAt(Date.now());
      setRefreshing(false);
    }
  }, [trailId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const loadMore = useCallback(async () => {
    const oldest = items?.at(-1)?.created_at;
    if (!oldest || !hasMore || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await fetchFeed({ trailId, before: oldest });
      setItems((current) => {
        const seen = new Set(current?.map((i) => i.id));
        return [...(current ?? []), ...page.filter((i) => !seen.has(i.id))];
      });
      setHasMore(page.length === FEED_PAGE_SIZE);
    } catch {
      // Keep what's shown; the next scroll retries.
    } finally {
      loadingMore.current = false;
    }
  }, [items, hasMore, trailId]);

  const toggleThanks = useCallback(async (item: FeedItem) => {
    const give = !item.viewer_gave_kudos;
    const patch = (gave: boolean, delta: number) =>
      setItems((current) =>
        current?.map((i) =>
          i.id === item.id ? { ...i, viewer_gave_kudos: gave, kudos_count: Math.max(0, i.kudos_count + delta) } : i,
        ) ?? null,
      );
    patch(give, give ? 1 : -1);
    try {
      await setThanks(item.kind, item.target_id, give);
    } catch {
      patch(!give, give ? -1 : 1);
    }
  }, []);

  return { items, error, refreshing, hasMore, fetchedAt, refresh, loadMore, toggleThanks };
}
