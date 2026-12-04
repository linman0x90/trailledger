import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { formatDistance, formatDuration, formatElevation } from '@/lib/geo';
import type { useTrackRecorder } from '@/lib/recording/use-track-recorder';

import { StatRow } from './stat-row';

type Recorder = ReturnType<typeof useTrackRecorder>;

type Props = {
  recorder: Recorder;
  /** Called after recording stops, to open the save screen. */
  onFinish: () => void;
};

/** Bottom panel on the map: a Record button, or live stats + Finish while recording. */
export function RecordPanel({ recorder, onFinish }: Props) {
  const { status, stats, startedAt, background, error, points, photos, addingPhoto } = recorder;
  const now = useNow(status === 'recording');

  if (status === 'loading') return null;

  if (status === 'idle' || status === 'starting') {
    return (
      <View style={styles.idleWrap}>
        {error && <Text style={styles.error}>{error}</Text>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start recording a trail"
          onPress={recorder.start}
          disabled={status === 'starting'}
          style={({ pressed }) => [styles.recordButton, pressed && styles.pressed]}>
          {status === 'starting' ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <View style={styles.recordDot} />
              <Text style={styles.recordText}>Record trail</Text>
            </>
          )}
        </Pressable>
      </View>
    );
  }

  // While paused, time stops at the last recorded point.
  const endTime = status === 'recording' ? now : (points.at(-1)?.t ?? startedAt);
  const elapsed = startedAt && endTime ? Math.max(0, endTime - startedAt) : 0;
  const finish = async () => {
    await recorder.stop();
    onFinish();
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {status === 'recording' ? (
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Recording</Text>
          </View>
        ) : (
          <Text style={styles.interrupted}>Recording paused</Text>
        )}
        {status === 'recording' && !background && (
          <Text style={styles.hint}>
            {Platform.OS === 'web' ? 'Keep this page open' : 'Keep the app open'}
          </Text>
        )}
      </View>

      <StatRow
        stats={[
          { label: 'Distance', value: formatDistance(stats.distanceM) },
          { label: 'Time', value: formatDuration(elapsed) },
          { label: 'Climb', value: formatElevation(stats.elevationGainM) },
        ]}
      />
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.photoRow}>
        {photos.length > 0 && (
          <View style={styles.photoCount} accessibilityLabel={`${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`}>
            <Image source={{ uri: photos.at(-1)!.uri }} style={styles.lastPhoto} contentFit="cover" />
            <Text style={styles.photoCountText}>{photos.length}</Text>
          </View>
        )}
        <Pressable
          style={[styles.photoButton, addingPhoto && styles.disabled]}
          disabled={addingPhoto}
          onPress={() => recorder.addPhotos('camera')}
          accessibilityRole="button"
          accessibilityLabel="Take a photo">
          <Text style={styles.photoButtonText}>📷 Camera</Text>
        </Pressable>
        <Pressable
          style={[styles.photoButton, addingPhoto && styles.disabled]}
          disabled={addingPhoto}
          onPress={() => recorder.addPhotos('library')}
          accessibilityRole="button"
          accessibilityLabel="Choose photos">
          {addingPhoto ? <ActivityIndicator color={COLORS.forest} /> : <Text style={styles.photoButtonText}>🖼 Choose</Text>}
        </Pressable>
      </View>

      <View style={styles.actions}>
        {status === 'interrupted' && (
          <Pressable style={[styles.button, styles.secondary]} onPress={recorder.start}>
            <Text style={styles.secondaryText}>Resume</Text>
          </Pressable>
        )}
        <Pressable style={[styles.button, styles.primary]} onPress={finish} accessibilityLabel="Finish recording">
          <Text style={styles.primaryText}>Finish</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Current time, ticking once a second while active. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const shadow = Platform.select({
  web: { boxShadow: '0 4px 16px rgba(0,0,0,0.18)' },
  default: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
});

const styles = StyleSheet.create({
  idleWrap: { alignItems: 'center', gap: 8 },
  recordButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.forest,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 999,
    minWidth: 180,
    justifyContent: 'center',
    ...shadow,
  },
  pressed: { opacity: 0.85 },
  recordDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: COLORS.record, borderWidth: 2, borderColor: '#fff' },
  recordText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  card: { backgroundColor: COLORS.card, borderRadius: 16, padding: 16, gap: 12, ...shadow },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.record },
  liveText: { color: COLORS.record, fontWeight: '700' },
  interrupted: { color: COLORS.muted, fontWeight: '700' },
  hint: { color: COLORS.muted, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  photoRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  photoButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  photoButtonText: { color: COLORS.forest, fontWeight: '700', fontSize: 15 },
  photoCount: { width: 42, height: 42 },
  lastPhoto: { width: 42, height: 42, borderRadius: 8, backgroundColor: '#eee' },
  photoCountText: {
    position: 'absolute',
    right: -6,
    top: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    overflow: 'hidden',
    backgroundColor: COLORS.forest,
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 20,
  },
  disabled: { opacity: 0.45 },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#eef2ec', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  error: { color: COLORS.record, fontSize: 13, textAlign: 'center', backgroundColor: '#fff', padding: 8, borderRadius: 8 },
});
