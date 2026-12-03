import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { RecordPanel } from '@/components/record-panel';
import { TrailMap } from '@/components/trail-map';
import { findTrail, type TrailFeatureProps } from '@/components/trail-map-types';
import { TrailPeek } from '@/components/trail-peek';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { toLineString } from '@/lib/geo';
import { useLocalTrailLines } from '@/lib/recording/use-local-trails';
import { useTrackRecorder } from '@/lib/recording/use-track-recorder';
import { regionLabel, useRegion } from '@/lib/region';
import { useMyGroups } from '@/lib/use-my-groups';
import { useUnreadActivity } from '@/lib/unread-activity';
import { useSharedTrailLines } from '@/lib/use-shared-trails';

export default function MapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ready, userId, profile } = useAuth();
  const [hasLocation, setHasLocation] = useState(Platform.OS === 'web');
  const recorder = useTrackRecorder();
  const localTrails = useLocalTrailLines();
  const sharedTrails = useSharedTrailLines();
  const myGroups = useMyGroups();
  const region = useRegion();
  const unread = useUnreadActivity();
  const requests = myGroups.data?.reduce((sum, g) => sum + g.pending_count, 0) ?? 0;
  // The trail whose card is open. Looked up in the current lines so the card stays up to date.
  const [selectedId, setSelectedId] = useState<string | null>(null);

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

  const trails = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({
      type: 'FeatureCollection',
      features: [...(sharedTrails?.features ?? []), ...(localTrails?.features ?? [])],
    }),
    [sharedTrails, localTrails],
  );

  const selected = useMemo(() => findTrail(trails, selectedId), [trails, selectedId]);

  const openTrail = useCallback(
    (trail: TrailFeatureProps) => {
      if (trail.shared) router.push({ pathname: '/t/[id]', params: { id: trail.id } });
      else router.push({ pathname: '/trails/[id]', params: { id: trail.id } });
    },
    [router],
  );

  // First tap shows the trail's card; tapping the same trail again opens it.
  const pressTrail = useCallback(
    (trail: TrailFeatureProps) => {
      // Don't navigate away mid-recording by accident.
      if (recorder.status === 'recording') return;
      if (trail.id === selectedId) openTrail(trail);
      else setSelectedId(trail.id);
    },
    [recorder.status, selectedId, openTrail],
  );
  const closeCard = useCallback(() => setSelectedId(null), []);
  const showCard = selected != null && recorder.status !== 'recording';

  return (
    <View style={styles.screen}>
      <TrailMap
        // A new starting county (picked in settings) opens a fresh map there.
        key={region.county.fips}
        showUserLocation={hasLocation || recording}
        trails={trails}
        liveTrack={liveTrack}
        followUser={recorder.status === 'recording'}
        onTrailPress={pressTrail}
        onMapPress={closeCard}
        highlightId={showCard ? selected.id : null}
        // Below the TrailLedger banner.
        mapTypeTop={insets.top + 76}
      />

      <View style={[styles.topBar, { top: insets.top + 12 }]} pointerEvents="box-none">
        <Pressable
          style={styles.banner}
          onPress={() => router.push('/county')}
          accessibilityRole="button"
          accessibilityLabel={`Starting county: ${region.county.name}. Change`}>
          <Text style={styles.title}>TrailLedger</Text>
          <Text style={styles.subtitle}>{regionLabel(region.county)} ▾</Text>
        </Pressable>
        <View style={styles.buttons} pointerEvents="box-none">
          <Pressable
            style={styles.chip}
            onPress={() => router.push('/feed')}
            accessibilityRole="button"
            accessibilityLabel={unread ? 'Recent, new activity' : 'Recent'}>
            <Text style={styles.chipText}>Recent</Text>
            {unread && <View style={styles.dot} />}
          </Pressable>
          <Pressable style={styles.chip} onPress={() => router.push('/trails')} accessibilityRole="button">
            <Text style={styles.chipText}>My trails</Text>
          </Pressable>
          {userId && (
            <Pressable
              style={styles.chip}
              onPress={() => router.push('/groups')}
              accessibilityRole="button"
              accessibilityLabel={requests ? `Groups, ${requests} join requests` : 'Groups'}>
              <Text style={styles.chipText}>Groups</Text>
              {requests > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{requests}</Text>
                </View>
              )}
            </Pressable>
          )}
          {ready &&
            (userId ? (
              <Pressable
                onPress={() => router.push('/account')}
                accessibilityRole="button"
                accessibilityLabel="Your account"
                style={styles.avatarButton}>
                <Avatar name={profile?.display_name ?? null} url={profile?.avatar_url ?? null} size={38} />
              </Pressable>
            ) : (
              <Pressable style={styles.chip} onPress={() => router.push('/account')} accessibilityRole="button">
                <Text style={styles.chipText}>Sign in</Text>
              </Pressable>
            ))}
        </View>
      </View>

      <View style={[styles.bottom, { bottom: insets.bottom + 24 }]} pointerEvents="box-none">
        <View style={styles.bottomInner} pointerEvents="box-none">
          {showCard && <TrailPeek trail={selected} onOpen={() => openTrail(selected)} onClose={closeCard} />}
          <RecordPanel recorder={recorder} onFinish={() => router.push('/record/save')} />
        </View>
      </View>
    </View>
  );
}

const glass = 'rgba(255,255,255,0.92)';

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
    gap: 8,
  },
  banner: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: glass, flexShrink: 1 },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.forest },
  subtitle: { fontSize: 12, color: COLORS.muted },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 6, flexShrink: 1 },
  chip: { backgroundColor: glass, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
  chipText: { color: COLORS.forest, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: COLORS.record,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  dot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.record,
    borderWidth: 2,
    borderColor: '#fff',
  },
  avatarButton: { borderRadius: 21, borderWidth: 2, borderColor: '#fff' },
  bottom: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bottomInner: { width: '100%', maxWidth: 520, gap: 10 },
});
