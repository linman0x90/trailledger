import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { ElevationSource } from '@/components/elevation-source';
import { GroupPicker } from '@/components/group-picker';
import { OfflineSaveButton } from '@/components/offline-save-button';
import { confirmMakePublic, PUBLIC_HINT, PublicTrailSwitch } from '@/components/public-trail-switch';
import { TrailDetailsForm, type TrailDetails } from '@/components/trail-details-form';
import { StatRow } from '@/components/stat-row';
import { TrailMap } from '@/components/trail-map';
import { TrailPhotoPicker } from '@/components/trail-photo-picker';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import {
  correctCommunityTrailElevation,
  setTrailCover,
  setTrailPublic,
  shareTrail,
  trailLink,
  updateCommunityTrail,
} from '@/lib/community';
import { correctLocalTrail } from '@/lib/elevation';
import { confirm } from '@/lib/confirm';
import { boundsOf, formatDistance, formatDuration, formatElevation, toLineString } from '@/lib/geo';
import { trackStore } from '@/lib/recording/store';
import { deleteTrailPhotos } from '@/lib/recording/trail-photos';
import type { LocalTrail, TrailPhoto } from '@/lib/recording/types';
import { shareLink } from '@/lib/share-link';
import { defaultGroupSelection, useMyGroups } from '@/lib/use-my-groups';
import { errorMessage } from '@/lib/error-message';

export default function TrailDetailScreen() {
  const { id, shareFailed } = useLocalSearchParams<{ id: string; shareFailed?: string }>();
  const router = useRouter();
  const { userId } = useAuth();
  const [trail, setTrail] = useState<LocalTrail | null | undefined>(undefined);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [makePublic, setMakePublic] = useState(false);
  const myGroups = useMyGroups();
  const [pickedGroups, setPickedGroups] = useState<string[] | null>(null);
  const groupIds = defaultGroupSelection(pickedGroups, myGroups.data);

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

  const share = async () => {
    if (!userId) {
      router.push('/account');
      return;
    }
    if (makePublic && !(await confirmMakePublic(trail.name))) return;
    setSharing(true);
    setShareError(null);
    try {
      await shareTrail(trail, groupIds);
      if (makePublic) await setTrailPublic(trail.id, true);
      setTrail({ ...trail, syncStatus: 'synced', remoteId: trail.id });
    } catch (e) {
      setShareError(errorMessage(e));
    } finally {
      setSharing(false);
    }
  };

  const saveDetails = async (details: TrailDetails) => {
    const updated = { ...trail, ...details };
    await trackStore.saveLocalTrail(updated);
    setTrail(updated);
    setEditing(false);
    setEditNote(null);
    if (trail.syncStatus === 'synced' && userId) {
      try {
        await updateCommunityTrail(trail.remoteId ?? trail.id, details);
      } catch {
        setEditNote('Saved on this device, but the shared copy wasn’t updated (no connection?). Edit it again later.');
      }
    }
  };

  const correctElevation = async () => {
    const corrected = await correctLocalTrail(trail);
    if (!corrected) throw new Error('Couldn’t load the terrain data. Try again with a better connection.');
    await trackStore.saveLocalTrail(corrected);
    setTrail(corrected);
    if (trail.syncStatus === 'synced' && userId) {
      await correctCommunityTrailElevation({ id: trail.remoteId ?? trail.id, points: corrected.points }).catch(() =>
        setEditNote('Corrected on this device, but the shared copy wasn’t updated. Correct it from the shared page.'),
      );
    }
  };

  const changePhotos = async (photos: TrailPhoto[], coverPhotoId: string | null) => {
    const shared = trail.syncStatus === 'synced';
    // Photos taken off an unshared trail are gone for good.
    if (!shared) deleteTrailPhotos(trail.photos?.filter((p) => !photos.some((kept) => kept.id === p.id)));
    const updated = { ...trail, photos, coverPhotoId };
    await trackStore.saveLocalTrail(updated);
    setTrail(updated);
    setPhotoNote(null);
    // The shared copy's photos have the same ids as these.
    if (shared && coverPhotoId && userId) {
      try {
        await setTrailCover(trail.remoteId ?? trail.id, coverPhotoId);
      } catch {
        setPhotoNote('Changed on this device, but not on the shared page (no connection?). Change it there later.');
      }
    }
  };
  const lastPoint = trail.points.at(-1);

  const remove = async () => {
    const ok = await confirm(
      `Delete “${trail.name}”?`,
      trail.syncStatus === 'synced'
        ? 'It will be removed from this device. The shared copy stays available to your groups.'
        : 'It will be removed from this device.',
      'Delete',
    );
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

      {(trail.syncStatus !== 'synced' || (trail.photos?.length ?? 0) > 0) && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Photos</Text>
          <TrailPhotoPicker
            photos={trail.photos ?? []}
            coverId={trail.coverPhotoId ?? null}
            onChange={changePhotos}
            fallback={lastPoint ? { lat: lastPoint.lat, lon: lastPoint.lon, ele: lastPoint.ele } : null}
            canAddRemove={trail.syncStatus !== 'synced'}
          />
          {trail.syncStatus === 'synced' && (
            <Text style={styles.muted}>To add photos to a shared trail, post them from its shared page.</Text>
          )}
          {photoNote && <Text style={styles.error}>{photoNote}</Text>}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Elevation</Text>
        <ElevationProfile points={trail.points} />
        <ElevationSource source={trail.elevationSource ?? 'gps'} onCorrect={correctElevation} />
      </View>

      {editing ? (
        <TrailDetailsForm
          initial={{ name: trail.name, difficulty: trail.difficulty, description: trail.description }}
          onCancel={() => setEditing(false)}
          onSave={saveDetails}
          note={trail.syncStatus === 'synced' ? 'Also updates the shared copy your groups see.' : undefined}
        />
      ) : (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.detail}>
              <Text style={styles.detailLabel}>Recorded </Text>
              {new Date(trail.recordedAt).toLocaleString()}
            </Text>
            <Pressable onPress={() => setEditing(true)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          </View>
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
          {editNote && <Text style={styles.error}>{editNote}</Text>}
        </View>
      )}

      <View style={styles.card}>
        {trail.syncStatus === 'synced' ? (
          <>
            <Text style={styles.detail}>✓ Shared. Choose which groups see it on the shared page.</Text>
            <View style={styles.actions}>
              <Pressable
                style={[styles.button, styles.primary]}
                onPress={() => router.push({ pathname: '/t/[id]', params: { id: trail.remoteId ?? trail.id } })}
                accessibilityRole="button">
                <Text style={styles.primaryText}>View shared page</Text>
              </Pressable>
              <Pressable
                style={[styles.button, styles.secondary]}
                onPress={() => shareLink(trail.name, trailLink(trail.remoteId ?? trail.id))}
                accessibilityRole="button">
                <Text style={styles.secondaryText}>Share link</Text>
              </Pressable>
            </View>
            {userId && <PublicTrailSwitch trailId={trail.remoteId ?? trail.id} trailName={trail.name} />}
          </>
        ) : (
          <>
            <Text style={styles.detail}>
              Saved on this device only. Share it with a group so its members can see it on the map, report
              conditions and add photos.
            </Text>
            {userId && (
              <GroupPicker
                groups={myGroups.data}
                error={myGroups.error}
                selected={groupIds}
                onChange={setPickedGroups}
              />
            )}
            {userId && (
              <View style={styles.publicRow}>
                <View style={styles.flex}>
                  <Text style={styles.detail}>Also make it public</Text>
                  <Text style={styles.muted}>{PUBLIC_HINT}</Text>
                </View>
                <Switch
                  value={makePublic}
                  onValueChange={setMakePublic}
                  trackColor={{ true: COLORS.forest }}
                  accessibilityLabel="Also make it public"
                />
              </View>
            )}
            {shareFailed === '1' && !shareError && (
              <Text style={styles.error}>Sharing didn’t go through (no connection?). Try again when you’re online.</Text>
            )}
            {shareError && <Text style={styles.error}>{shareError}</Text>}
            <Pressable
              style={[styles.button, styles.primary, (sharing || (userId != null && !groupIds.length)) && styles.disabled]}
              onPress={share}
              disabled={sharing || (userId != null && !groupIds.length)}
              accessibilityRole="button">
              {sharing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {!userId
                    ? 'Sign in to share'
                    : groupIds.length > 1
                      ? `Share with ${groupIds.length} groups`
                      : 'Share with group'}
                </Text>
              )}
            </Pressable>
          </>
        )}
      </View>

      <OfflineSaveButton trail={{ id: trail.id, name: trail.name, points: trail.points }} />

      <Pressable onPress={remove} style={styles.deleteButton} accessibilityRole="button">
        <Text style={styles.deleteText}>
          {trail.syncStatus === 'synced' ? 'Remove from this device' : 'Delete trail'}
        </Text>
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
  flex: { flex: 1 },
  publicRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  link: { color: COLORS.forest, fontWeight: '700' },
  detailLabel: { color: COLORS.muted },
  description: { color: COLORS.ink, marginTop: 6, lineHeight: 20 },
  muted: { color: COLORS.muted, fontSize: 13, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 6 },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.6 },
  error: { color: COLORS.record },
  deleteButton: { alignItems: 'center', paddingVertical: 12 },
  deleteText: { color: COLORS.record, fontWeight: '600' },
});
