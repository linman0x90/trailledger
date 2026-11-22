import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text } from 'react-native';

import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import type { FeedItem } from '@/lib/community';
import { useFeed } from '@/lib/use-feed';

import { FeedCard } from './feed-card';

type Props = {
  /** Only activity on this trail. */
  trailId?: string;
  header?: ReactElement;
  emptyText?: string;
};

/** Scrolling list of community activity with pull-to-refresh and paging. */
export function FeedList({ trailId, header, emptyText = 'Nothing yet.' }: Props) {
  const router = useRouter();
  const { userId } = useAuth();
  const feed = useFeed(trailId);

  const onThanks = (item: FeedItem) => {
    if (!userId) router.push('/account');
    else feed.toggleThanks(item);
  };

  return (
    <FlatList
      data={feed.items ?? []}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={header}
      refreshing={feed.refreshing && feed.items != null}
      onRefresh={feed.refresh}
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={
        feed.items == null ? (
          <ActivityIndicator style={styles.loading} />
        ) : (
          <Text style={styles.empty}>{feed.error ?? emptyText}</Text>
        )
      }
      ListFooterComponent={
        feed.items?.length && feed.hasMore ? <ActivityIndicator style={styles.loading} /> : undefined
      }
      renderItem={({ item }) => (
        <FeedCard item={item} now={feed.fetchedAt} viewerId={userId} onThanks={onThanks} hideTrail={trailId != null} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' },
  loading: { padding: 24 },
  empty: { color: COLORS.muted, textAlign: 'center', padding: 24 },
});
