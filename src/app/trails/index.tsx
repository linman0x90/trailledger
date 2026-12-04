import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { COLORS } from '@/constants/colors';
import { errorMessage } from '@/lib/error-message';
import { formatDistance, formatElevation } from '@/lib/geo';
import { GPS_FILE_TYPES } from '@/lib/gps-import';
import { pickGpsFile, setPendingImport } from '@/lib/import-trail';
import { useLocalTrails } from '@/lib/recording/use-local-trails';

export default function TrailsScreen() {
  const router = useRouter();
  const { trails } = useLocalTrails();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const importFile = async () => {
    setImporting(true);
    setImportError(null);
    try {
      const trail = await pickGpsFile();
      if (!trail) return;
      setPendingImport(trail);
      router.push({ pathname: '/record/save', params: { imported: '1' } });
    } catch (e) {
      setImportError(errorMessage(e));
    } finally {
      setImporting(false);
    }
  };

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
      ListHeaderComponent={
        <View style={styles.importBlock}>
          <Pressable
            style={[styles.importButton, importing && styles.pressed]}
            onPress={importFile}
            disabled={importing}
            accessibilityRole="button">
            {importing ? (
              <ActivityIndicator color={COLORS.forest} />
            ) : (
              <Text style={styles.importText}>⤓ Import from a GPS file</Text>
            )}
          </Pressable>
          <Text style={styles.date}>{GPS_FILE_TYPES}, from a GPS unit, watch or another app.</Text>
          {importError && <Text style={styles.error}>{importError}</Text>}
        </View>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No trails yet</Text>
          <Text style={styles.emptyText}>
            Tap “Record trail” on the map, walk the route, then tap Finish to save it here. Or import one from a GPS
            file.
          </Text>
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
  importBlock: { gap: 4, alignItems: 'center', marginBottom: 4 },
  importButton: {
    alignSelf: 'stretch',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  importText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  error: { color: COLORS.record, textAlign: 'center' },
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
