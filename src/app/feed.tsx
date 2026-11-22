import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FeedList } from '@/components/feed-list';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';

/** What neighbors have been up to: shared trails, trail reports, work days, photos. */
export default function FeedScreen() {
  const router = useRouter();
  const { ready, userId } = useAuth();

  const header =
    ready && !userId ? (
      <View style={styles.banner}>
        <Text style={styles.bannerText}>Sign in to share your trails and say thanks to neighbors.</Text>
        <Pressable onPress={() => router.push('/account')} accessibilityRole="button" style={styles.bannerButton}>
          <Text style={styles.bannerButtonText}>Sign in</Text>
        </Pressable>
      </View>
    ) : undefined;

  return (
    <FeedList
      header={header}
      emptyText="No activity yet. Record a trail and share it to get things started!"
    />
  );
}

const styles = StyleSheet.create({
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
