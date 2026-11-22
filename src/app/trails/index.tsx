import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { COLORS } from '@/constants/colors';
import { formatDistance, formatElevation } from '@/lib/geo';
import { useLocalTrails } from '@/lib/recording/use-local-trails';

export default function TrailsScreen() {
  const router = useRouter();
  const { trails } = useLocalTrails();

  if (!trails) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <FlatList
      data={trails}
      keyExtractor={(t) => t.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No trails yet</Text>
          <Text style={styles.emptyText}>Tap “Record trail” on the map, walk the route, then tap Finish to save it here.</Text>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => router.push({ pathname: '/trails/[id]', params: { id: item.id } })}
          accessibilityRole="button">
          <View style={styles.rowMain}>
            <Text style={styles.name} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.meta}>
              {formatDistance(item.stats.distanceM)} · {formatElevation(item.stats.elevationGainM)} climb
              {item.difficulty ? ` · ${DIFFICULTY_LABEL[item.difficulty]}` : ''}
            </Text>
            <Text style={styles.date}>Recorded {new Date(item.recordedAt).toLocaleDateString()}</Text>
          </View>
          <View style={[styles.badge, item.syncStatus === 'synced' ? styles.badgeSynced : styles.badgeLocal]}>
            <Text style={styles.badgeText}>{item.syncStatus === 'synced' ? 'Shared' : 'On device'}</Text>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 16, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pressed: { opacity: 0.7 },
  rowMain: { flex: 1, gap: 3 },
  name: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  meta: { color: COLORS.ink },
  date: { color: COLORS.muted, fontSize: 12 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  badgeLocal: { backgroundColor: '#f1ede4' },
  badgeSynced: { backgroundColor: '#e3efe0' },
  badgeText: { fontSize: 11, fontWeight: '600', color: COLORS.muted },
  empty: { alignItems: 'center', padding: 32, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: { color: COLORS.muted, textAlign: 'center', maxWidth: 320 },
});
