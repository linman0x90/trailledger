import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FeedList } from '@/components/feed-list';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { markActivitySeen } from '@/lib/unread-activity';
import { useMyGroups } from '@/lib/use-my-groups';

/** What your groups have been up to: shared trails, trail reports, work days, photos. */
export default function FeedScreen() {
  const router = useRouter();
  const { ready, userId } = useAuth();
  const myGroups = useMyGroups();

  // Opening Recent clears the dot on the map's Recent button.
  useFocusEffect(
    useCallback(() => {
      if (userId) markActivitySeen(userId).catch(() => undefined);
    }, [userId]),
  );

  if (ready && !userId) {
    return (
      <View style={styles.page}>
        <View style={styles.banner}>
          <Text style={styles.bannerText}>Sign in to see what your groups have been up to.</Text>
          <Pressable onPress={() => router.push('/account')} accessibilityRole="button" style={styles.bannerButton}>
            <Text style={styles.bannerButtonText}>Sign in</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const header =
    myGroups.data?.length === 0 ? (
      <View style={styles.banner}>
        <Text style={styles.bannerText}>You’ll see activity on trails shared with your groups. Join or start one.</Text>
        <Pressable onPress={() => router.push('/groups')} accessibilityRole="button" style={styles.bannerButton}>
          <Text style={styles.bannerButtonText}>Groups</Text>
        </Pressable>
      </View>
    ) : undefined;

  return (
    <FeedList
      header={header}
      emptyText="No activity yet. Record a trail and share it with a group to get things started!"
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#e3efe0',
    borderRadius: 14,
    padding: 14,
  },
  bannerText: { flex: 1, color: COLORS.ink },
  bannerButton: { backgroundColor: COLORS.forest, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  bannerButtonText: { color: '#fff', fontWeight: '700' },
});
