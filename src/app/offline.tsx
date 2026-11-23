import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/error-message';
import {
  estimateRegionArea,
  formatBytes,
  offlineSupported,
  removeOfflineArea,
  saveRegionOffline,
  useOfflineAreas,
  type OfflineArea,
} from '@/lib/offline-maps';
import { regionAreaId, regionLabel, useRegion } from '@/lib/region';

/** Maps saved on this device for use with no cell signal. */
export default function OfflineMapsScreen() {
  const router = useRouter();
  const { areas, progress } = useOfflineAreas();
  const { county } = useRegion();
  const [error, setError] = useState<string | null>(null);

  if (!offlineSupported()) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>This browser can’t save maps offline. Try Chrome, Edge, Firefox or Safari.</Text>
      </View>
    );
  }

  const regionId = regionAreaId(county);
  const region = areas.find((a) => a.id === regionId);
  const regionEstimate = estimateRegionArea(county);
  // Overviews saved for counties picked earlier.
  const otherRegions = areas
    .filter((a) => a.kind === 'region' && a.id !== regionId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const trails = areas.filter((a) => a.kind === 'trail').sort((a, b) => a.name.localeCompare(b.name));
  const total = areas.reduce((sum, a) => sum + a.bytes, 0);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = async (area: OfflineArea) => {
    if (await confirm(`Remove “${area.name}”?`, 'Its saved map will be deleted from this device.', 'Remove')) {
      await run(() => removeOfflineArea(area.id));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.intro}>
        Saved maps work with no cell signal: the basemap, shaded terrain, and (for shared trails) the trail page.
        Recording a trail never needs a signal. Save maps on Wi-Fi before you head out.
      </Text>
      {Platform.OS === 'web' && (
        <Text style={styles.intro}>
          On a phone browser, add this site to your home screen so it opens offline like an app. Open it once with a
          signal after each update.
        </Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.title}>{regionLabel(county)} overview</Text>
          <Pressable onPress={() => router.push('/county')} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>Change county</Text>
          </Pressable>
        </View>
        <Text style={styles.muted}>
          Roads, towns, lakes and terrain for the whole county, for finding your way to a trailhead. For trail-level
          detail, save each trail from its page.
        </Text>
        <AreaRow
          area={region}
          progress={progress[regionId]}
          estimate={regionEstimate.bytes}
          onSave={() => run(() => saveRegionOffline(county))}
          onRemove={() => region && remove(region)}
        />
      </View>
      {otherRegions.map((a) => (
        <View key={a.id} style={styles.card}>
          <Text style={styles.title}>{a.name}</Text>
          <AreaRow area={a} progress={progress[a.id]} onRemove={() => remove(a)} />
        </View>
      ))}

      <Text style={styles.heading}>Trails</Text>
      {trails.length === 0 && (
        <Text style={styles.muted}>None yet. Open a trail and tap “Save map offline”.</Text>
      )}
      {trails.map((a) => (
        <View key={a.id} style={styles.card}>
          <Pressable
            onPress={() =>
              a.trail
                ? router.push({ pathname: '/t/[id]', params: { id: a.trailId! } })
                : router.push({ pathname: '/trails/[id]', params: { id: a.trailId! } })
            }
            accessibilityRole="link">
            <Text style={styles.trailName}>{a.name}</Text>
          </Pressable>
          <AreaRow area={a} progress={progress[a.id]} onRemove={() => remove(a)} />
        </View>
      ))}

      {areas.length > 0 && <Text style={styles.total}>Using about {formatBytes(total)} on this device.</Text>}
    </ScrollView>
  );
}

function AreaRow({
  area,
  progress,
  estimate,
  onSave,
  onRemove,
}: {
  area?: OfflineArea;
  progress?: number;
  estimate?: number;
  onSave?: () => void;
  onRemove: () => void;
}) {
  if (progress != null) {
    return (
      <View style={styles.gap}>
        <Text style={styles.status}>Saving… {Math.round(progress * 100)}%</Text>
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${Math.max(3, progress * 100)}%` }]} />
        </View>
      </View>
    );
  }
  if (!area || area.status === 'failed') {
    return (
      <View style={styles.gap}>
        {area?.error && <Text style={styles.error}>{area.error}</Text>}
        {onSave && (
          <Pressable style={styles.button} onPress={onSave} accessibilityRole="button">
            <Text style={styles.buttonText}>Save{estimate ? ` (about ${formatBytes(estimate)})` : ''}</Text>
          </Pressable>
        )}
      </View>
    );
  }
  return (
    <View style={styles.row}>
      <Text style={[styles.status, area.status !== 'complete' && styles.warn]}>
        {area.status === 'complete' ? '✓ Saved' : 'Partly saved'} · {formatBytes(area.bytes)} ·{' '}
        {new Date(area.savedAt).toLocaleDateString()}
      </Text>
      <View style={styles.actions}>
        {onSave && (
          <Pressable onPress={onSave} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>Update</Text>
          </Pressable>
        )}
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button">
          <Text style={styles.danger}>Remove</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  intro: { color: COLORS.muted, lineHeight: 20 },
  text: { color: COLORS.ink, textAlign: 'center' },
  heading: { fontSize: 17, fontWeight: '700', color: COLORS.ink, marginTop: 8 },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  title: { fontWeight: '700', color: COLORS.ink, fontSize: 16 },
  trailName: { fontWeight: '700', color: COLORS.forest, fontSize: 16 },
  muted: { color: COLORS.muted, fontSize: 13, lineHeight: 18 },
  status: { color: COLORS.ink, fontSize: 13, flexShrink: 1 },
  warn: { color: COLORS.record },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 16 },
  gap: { gap: 6 },
  link: { color: COLORS.forest, fontWeight: '700' },
  danger: { color: COLORS.record, fontWeight: '700' },
  error: { color: COLORS.record },
  total: { color: COLORS.muted, fontSize: 12, textAlign: 'center', marginTop: 8 },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#ece8df', overflow: 'hidden' },
  fill: { height: 8, backgroundColor: COLORS.moss },
  button: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: COLORS.forest,
  },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
