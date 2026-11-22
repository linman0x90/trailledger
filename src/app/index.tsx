import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecordPanel } from '@/components/record-panel';
import { TrailMap } from '@/components/trail-map';
import { COLORS } from '@/constants/colors';
import { toLineString } from '@/lib/geo';
import { useLocalTrailLines } from '@/lib/recording/use-local-trails';
import { useTrackRecorder } from '@/lib/recording/use-track-recorder';
import { REGION } from '@/lib/region';

export default function MapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [hasLocation, setHasLocation] = useState(Platform.OS === 'web');
  const recorder = useTrackRecorder();
  const savedTrails = useLocalTrailLines();

  useEffect(() => {
    // On web the browser prompts when the user taps the locate button instead.
    if (Platform.OS === 'web') return;
    Location.requestForegroundPermissionsAsync().then(({ granted }) => setHasLocation(granted));
  }, []);

  const recording = recorder.status === 'recording' || recorder.status === 'interrupted';
  const liveTrack = useMemo(
    () => (recording ? toLineString(recorder.points) : null),
    [recording, recorder.points],
  );

  return (
    <View style={styles.screen}>
      <TrailMap
        showUserLocation={hasLocation || recording}
        trails={savedTrails}
        liveTrack={liveTrack}
        followUser={recorder.status === 'recording'}
      />

      <View style={[styles.topBar, { top: insets.top + 12 }]} pointerEvents="box-none">
        <View style={styles.banner}>
          <Text style={styles.title}>TrailLedger</Text>
          <Text style={styles.subtitle}>{REGION.name}</Text>
        </View>
        <Pressable
          style={styles.trailsButton}
          onPress={() => router.push('/trails')}
          accessibilityRole="button">
          <Text style={styles.trailsButtonText}>My trails</Text>
        </Pressable>
      </View>

      <View style={[styles.bottom, { bottom: insets.bottom + 24 }]} pointerEvents="box-none">
        <View style={styles.bottomInner} pointerEvents="box-none">
          <RecordPanel recorder={recorder} onFinish={() => router.push('/record/save')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: 12,
    // Leave room for the web map's zoom/locate/terrain buttons on the right.
    right: Platform.OS === 'web' ? 60 : 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  banner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.forest },
  subtitle: { fontSize: 12, color: COLORS.muted },
  trailsButton: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  trailsButtonText: { color: COLORS.forest, fontWeight: '700' },
  bottom: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bottomInner: { width: '100%', maxWidth: 520 },
});
