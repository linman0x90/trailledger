import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { DifficultyPicker } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { StatRow } from '@/components/stat-row';
import { confirmMakePublic, PUBLIC_HINT } from '@/components/public-trail-switch';
import { TrailPhotoPicker } from '@/components/trail-photo-picker';
import { COLORS } from '@/constants/colors';
import { confirm } from '@/lib/confirm';
import { ELEVATION_SOURCE_LABEL, terrainCorrectedPoints } from '@/lib/elevation';
import { formatDistance, formatDuration, formatElevation, trackStats, type TrackPoint } from '@/lib/geo';
import { stopRecording } from '@/lib/recording/recorder';
import { trackStore } from '@/lib/recording/store';
import { deleteTrailPhotos } from '@/lib/recording/trail-photos';
import type { Difficulty, LocalTrail, TrailPhoto } from '@/lib/recording/types';
import { GroupPicker } from '@/components/group-picker';
import { useAuth } from '@/lib/auth';
import { setTrailPublic, shareTrail } from '@/lib/community';
import { getPendingImport, setPendingImport } from '@/lib/import-trail';
import { defaultGroupSelection, useMyGroups } from '@/lib/use-my-groups';

export default function SaveTrailScreen() {
  const router = useRouter();
  // Opened from "Import from a GPS file" rather than at the end of a recording.
  const isImport = useLocalSearchParams<{ imported?: string }>().imported === '1';
  const [imported] = useState(() => (isImport ? getPendingImport() : null));
  const [points, setPoints] = useState<TrackPoint[] | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [name, setName] = useState(imported?.name ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState<TrailPhoto[]>([]);
  const [coverId, setCoverId] = useState<string | null>(null);
  const { userId } = useAuth();
  const myGroups = useMyGroups();
  const [pickedGroups, setPickedGroups] = useState<string[] | null>(null);
  const groupIds = defaultGroupSelection(pickedGroups, myGroups.data);
  const shareNow = userId != null && groupIds.length > 0;
  const [makePublic, setMakePublic] = useState(false);

  // Terrain heights for the recorded line: undefined while loading, null if unavailable (e.g. no signal).
  const [terrain, setTerrain] = useState<TrackPoint[] | null>();

  useEffect(() => {
    let cancelled = false;
    const load: Promise<[TrackPoint[], number | null, TrailPhoto[]]> = isImport
      ? Promise.resolve([imported?.points ?? [], imported?.points[0]?.t ?? null, []])
      : Promise.all([trackStore.getActivePoints(), trackStore.getActiveStartedAt(), trackStore.getActivePhotos()]);
    load.then(async ([p, s, taken]) => {
      if (cancelled) return;
      setPoints(p);
      setStartedAt(s);
      setPhotos(taken);
      setCoverId(taken[0]?.id ?? null);
      const corrected = p.length >= 2 ? await terrainCorrectedPoints(p) : null;
      if (!cancelled) setTerrain(corrected);
    });
    return () => {
      cancelled = true;
    };
  }, [isImport, imported]);

  // Use terrain heights once they're in; GPS altitude until then (or if they never arrive).
  const shownPoints = terrain ?? points;
  const stats = useMemo(() => trackStats(shownPoints ?? []), [shownPoints]);
  const tooShort = (points?.length ?? 0) < 2;
  const canSave = !tooShort && name.trim().length > 0 && !saving;

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const changePhotos = (next: TrailPhoto[], cover: string | null) => {
    // A photo taken off the list is gone for good.
    deleteTrailPhotos(photos.filter((p) => !next.some((kept) => kept.id === p.id)));
    setPhotos(next);
    setCoverId(cover);
    // Keep them with the recording, so they survive leaving this screen before saving.
    if (!isImport) trackStore.setActivePhotos(next).catch(() => undefined);
  };
  const lastPoint = points?.at(-1);

  const save = async () => {
    if (!points || !canSave) return;
    setSaving(true);
    const trail: LocalTrail = {
      id: randomUUID(),
      name: name.trim(),
      difficulty,
      description: description.trim() || null,
      points: shownPoints ?? points,
      stats,
      recordedAt: startedAt ?? points[0].t,
      createdAt: Date.now(),
      syncStatus: 'pending',
      remoteId: null,
      elevationSource: terrain ? 'dem' : 'gps',
      photos,
      coverPhotoId: photos.length ? (photos.find((p) => p.id === coverId) ?? photos[0]).id : null,
    };
    // Always keep a copy on the device first, so nothing is lost if sharing fails out on the trail.
    await trackStore.saveLocalTrail(trail);
    if (isImport) setPendingImport(null);
    else await trackStore.clearActive();

    let shareFailed = false;
    if (shareNow) {
      try {
        await shareTrail(trail, groupIds);
        if (makePublic) await setTrailPublic(trail.id, true);
      } catch {
        shareFailed = true;
      }
    }
    router.replace({
      pathname: '/trails/[id]',
      params: shareFailed ? { id: trail.id, shareFailed: '1' } : { id: trail.id },
    });
  };

  const discard = async () => {
    if (isImport) {
      deleteTrailPhotos(photos);
      setPendingImport(null);
      leave();
      return;
    }
    const ok = await confirm('Discard this recording?', 'The track will be deleted from this device.', 'Discard');
    if (!ok) return;
    await stopRecording();
    deleteTrailPhotos(photos);
    await trackStore.clearActive();
    leave();
  };

  if (!points) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isImport && <Stack.Screen options={{ title: 'Import trail' }} />}
        <View style={styles.card}>
          <StatRow
            compact
            stats={[
              { label: 'Distance', value: formatDistance(stats.distanceM) },
              {
                label: 'Time',
                value:
                  imported && !imported.timed
                    ? '—'
                    : formatDuration(startedAt ? points.at(-1)!.t - startedAt : stats.durationMs),
              },
              { label: 'Climb', value: formatElevation(stats.elevationGainM) },
              { label: 'Descent', value: formatElevation(stats.elevationLossM) },
            ]}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Elevation</Text>
          <ElevationProfile points={shownPoints ?? points} />
          <Text style={styles.hint}>
            {terrain === undefined
              ? 'Checking USGS terrain data for accurate heights…'
              : terrain
                ? ELEVATION_SOURCE_LABEL.dem
                : `${ELEVATION_SOURCE_LABEL.gps} They’ll be corrected from terrain data when you share it.`}
          </Text>
        </View>

        {tooShort ? (
          <Text style={styles.warning}>
            {isImport && !imported
              ? 'The imported file is no longer open. Go back and import it again.'
              : 'Not enough GPS points were recorded to save a trail. Try recording outdoors with a clear view of the sky.'}
          </Text>
        ) : (
          <View style={styles.card}>
            <Text style={styles.label}>Trail name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Lake Isabella loop"
              placeholderTextColor="#9b968b"
              style={styles.input}
              maxLength={120}
              autoFocus
              returnKeyType="done"
            />

            <Text style={styles.label}>Difficulty</Text>
            <DifficultyPicker value={difficulty} onChange={setDifficulty} />

            <Text style={styles.label}>Photos</Text>
            <TrailPhotoPicker
              photos={photos}
              coverId={coverId}
              onChange={changePhotos}
              fallback={lastPoint ? { lat: lastPoint.lat, lon: lastPoint.lon, ele: lastPoint.ele } : null}
              disabled={saving}
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Parking, trail conditions, highlights…"
              placeholderTextColor="#9b968b"
              style={[styles.input, styles.multiline]}
              multiline
              maxLength={4000}
            />

            {userId && (
              <View style={styles.shareBlock}>
                <Text style={styles.label}>Share with groups</Text>
                <Text style={styles.hint}>Members of the groups you tick see it on their map and in Recent activity.</Text>
                <GroupPicker
                  groups={myGroups.data}
                  error={myGroups.error}
                  selected={groupIds}
                  onChange={setPickedGroups}
                />
                {shareNow && (
                  <View style={styles.publicRow}>
                    <View style={styles.flex}>
                      <Text style={styles.label}>Also make it public</Text>
                      <Text style={styles.hint}>{PUBLIC_HINT}</Text>
                    </View>
                    <Switch
                      value={makePublic}
                      onValueChange={async (v) => {
                        if (v && !(await confirmMakePublic(name.trim() || 'this trail'))) return;
                        setMakePublic(v);
                      }}
                      trackColor={{ true: COLORS.forest }}
                      accessibilityLabel="Also make it public"
                    />
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        <Pressable
          style={[styles.button, styles.primary, !canSave && styles.disabled]}
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button">
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save trail</Text>}
        </Pressable>
        <Pressable style={[styles.button, styles.danger]} onPress={discard} accessibilityRole="button">
          <Text style={styles.dangerText}>{isImport ? 'Cancel import' : 'Discard recording'}</Text>
        </Pressable>
        <Text style={styles.footnote}>
          {userId
            ? shareNow
              ? 'A copy is also kept on this device.'
              : 'Saved on this device only. You can share it with a group later.'
            : 'Saved on this device. Sign in to share trails with your groups.'}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  sectionTitle: { fontWeight: '700', color: COLORS.ink, marginBottom: 4 },
  label: { fontWeight: '600', color: COLORS.ink, marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff',
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  button: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  danger: { backgroundColor: 'transparent' },
  dangerText: { color: COLORS.record, fontWeight: '600' },
  warning: { color: COLORS.record, backgroundColor: '#fbeeec', padding: 12, borderRadius: 10 },
  shareBlock: { gap: 4, marginTop: 8 },
  publicRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  hint: { color: COLORS.muted, fontSize: 12 },
  footnote: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
});
