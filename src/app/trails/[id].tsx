import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { StatRow } from '@/components/stat-row';
import { TrailMap } from '@/components/trail-map';
import { COLORS } from '@/constants/colors';
import { confirm } from '@/lib/confirm';
import { boundsOf, formatDistance, formatDuration, formatElevation, toLineString } from '@/lib/geo';
import { trackStore } from '@/lib/recording/store';
import type { LocalTrail } from '@/lib/recording/types';

export default function TrailDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [trail, setTrail] = useState<LocalTrail | null | undefined>(undefined);

  useEffect(() => {
    trackStore.getLocalTrail(id).then(setTrail);
  }, [id]);

  const line = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString> | undefined>(
    () =>
      trail
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: toLineString(trail.points) }] }
        : undefined,
    [trail],
  );

  if (trail === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (trail === null) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This trail is no longer on this device.</Text>
      </View>
    );
  }

  const remove = async () => {
    const ok = await confirm(`Delete “${trail.name}”?`, 'It will be removed from this device.', 'Delete');
    if (!ok) return;
    await trackStore.deleteLocalTrail(trail.id);
    if (router.canGoBack()) router.back();
    else router.replace('/trails');
  };

  const { stats } = trail;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: trail.name }} />

      <View style={styles.mapWrap}>
        <TrailMap trails={line} initialBounds={boundsOf(trail.points)} />
      </View>

      <View style={styles.card}>
        <StatRow
          compact
          stats={[
            { label: 'Distance', value: formatDistance(stats.distanceM) },
            { label: 'Climb', value: formatElevation(stats.elevationGainM) },
            { label: 'Descent', value: formatElevation(stats.elevationLossM) },
            { label: 'Time', value: formatDuration(stats.durationMs) },
          ]}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Elevation</Text>
        <ElevationProfile points={trail.points} />
      </View>

      <View style={styles.card}>
        <Text style={styles.detail}>
          <Text style={styles.detailLabel}>Recorded </Text>
          {new Date(trail.recordedAt).toLocaleString()}
        </Text>
        {trail.difficulty && (
          <Text style={styles.detail}>
            <Text style={styles.detailLabel}>Difficulty </Text>
            {DIFFICULTY_LABEL[trail.difficulty]}
          </Text>
        )}
        <Text style={styles.detail}>
          <Text style={styles.detailLabel}>Elevation range </Text>
          {formatElevation(stats.minElevationM)} – {formatElevation(stats.maxElevationM)}
        </Text>
        {trail.description && <Text style={styles.description}>{trail.description}</Text>}
        <Text style={styles.muted}>
          {trail.syncStatus === 'synced' ? 'Shared with neighbors.' : 'Saved on this device only.'}
        </Text>
      </View>

      <Pressable onPress={remove} style={styles.deleteButton} accessibilityRole="button">
        <Text style={styles.deleteText}>Delete trail</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' },
  mapWrap: { height: 300, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 6, borderWidth: 1, borderColor: COLORS.border },
  sectionTitle: { fontWeight: '700', color: COLORS.ink, marginBottom: 4 },
  detail: { color: COLORS.ink },
  detailLabel: { color: COLORS.muted },
  description: { color: COLORS.ink, marginTop: 6, lineHeight: 20 },
  muted: { color: COLORS.muted, fontSize: 13, marginTop: 4 },
  deleteButton: { alignItems: 'center', paddingVertical: 12 },
  deleteText: { color: COLORS.record, fontWeight: '600' },
});
