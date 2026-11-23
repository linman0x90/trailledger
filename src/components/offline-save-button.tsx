import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import type { CommunityTrail, TrailMarker } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/error-message';
import type { TrackPoint } from '@/lib/geo';
import {
  estimateTrailArea,
  formatBytes,
  offlineSupported,
  removeOfflineArea,
  saveTrailOffline,
  trailAreaId,
  useOfflineAreas,
} from '@/lib/offline-maps';

type Props = {
  trail: { id: string; name: string; points: TrackPoint[] };
  /** Shared trails: the page's data, saved so the page opens offline too. */
  snapshot?: { trail: CommunityTrail; markers: TrailMarker[] };
};

/** "Save map offline" for one trail, with progress and a way to remove it. */
export function OfflineSaveButton({ trail, snapshot }: Props) {
  const router = useRouter();
  const { areas, progress } = useOfflineAreas();
  const [error, setError] = useState<string | null>(null);
  const id = trailAreaId(trail.id);
  const area = areas.find((a) => a.id === id);
  const saving = progress[id];

  if (!offlineSupported() || trail.points.length < 2) return null;

  const save = async () => {
    setError(null);
    try {
      await saveTrailOffline(trail, snapshot);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = async () => {
    const ok = await confirm('Remove offline map?', `The saved map around “${trail.name}” will be deleted from this device.`, 'Remove');
    if (ok) await removeOfflineArea(id).catch((e) => setError(errorMessage(e)));
  };

  let body;
  if (saving != null) {
    body = (
      <>
        <Text style={styles.title}>Saving map… {Math.round(saving * 100)}%</Text>
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${Math.max(3, saving * 100)}%` }]} />
        </View>
        <Text style={styles.muted}>You can leave this page; it keeps going while the app is open.</Text>
      </>
    );
  } else if (area && area.status !== 'failed') {
    body = (
      <>
        <View style={styles.row}>
          <Text style={styles.title}>{area.status === 'complete' ? '✓ Map saved offline' : 'Map partly saved'}</Text>
          <Text style={styles.muted}>{formatBytes(area.bytes)}</Text>
        </View>
        <Text style={styles.muted}>
          {area.status === 'complete'
            ? `The map around this trail works with no signal${snapshot ? ', and so does this page' : ''}.`
            : `${area.error ?? 'Some files didn’t download.'} Try again with a better connection.`}
        </Text>
        <View style={styles.row}>
          <Pressable onPress={save} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{area.status === 'complete' ? 'Update' : 'Try again'}</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/offline')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.link}>All offline maps</Text>
          </Pressable>
          <Pressable onPress={remove} hitSlop={8} accessibilityRole="button">
            <Text style={styles.danger}>Remove</Text>
          </Pressable>
        </View>
      </>
    );
  } else {
    const estimate = estimateTrailArea(trail);
    body = (
      <>
        <Pressable style={styles.button} onPress={save} accessibilityRole="button">
          <Text style={styles.buttonText}>Save map offline</Text>
        </Pressable>
        <Text style={styles.muted}>
          About {formatBytes(estimate.bytes)}. Keeps the map, terrain and this trail available with no cell signal. Best
          done on Wi-Fi before you go.
        </Text>
      </>
    );
  }

  return (
    <View style={styles.card}>
      {body}
      {(error || area?.status === 'failed') && <Text style={styles.error}>{error ?? area?.error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontWeight: '700', color: COLORS.ink },
  muted: { color: COLORS.muted, fontSize: 13, lineHeight: 18 },
  link: { color: COLORS.forest, fontWeight: '700' },
  danger: { color: COLORS.record, fontWeight: '700' },
  error: { color: COLORS.record },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#ece8df', overflow: 'hidden' },
  fill: { height: 8, backgroundColor: COLORS.moss },
  button: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  buttonText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
});
