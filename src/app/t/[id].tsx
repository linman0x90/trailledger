import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { ElevationSource } from '@/components/elevation-source';
import { FeedList } from '@/components/feed-list';
import { GroupPicker } from '@/components/group-picker';
import { MaintenanceHistory } from '@/components/maintenance-history';
import { StatRow } from '@/components/stat-row';
import { TrailCover } from '@/components/trail-cover';
import { TrailMap } from '@/components/trail-map';
import { OfflineSaveButton } from '@/components/offline-save-button';
import { TrailDetailsForm } from '@/components/trail-details-form';
import { TrailStatusControl } from '@/components/trail-status-control';
import { NOTE_COLOR, type MarkerProps } from '@/components/trail-map-types';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import {
  deleteCommunityTrail,
  fetchCommunityTrail,
  fetchTrailMarkers,
  ISSUE_KINDS,
  resolveNote,
  correctCommunityTrailElevation,
  setTrailPublic,
  trailLink,
  updateCommunityTrail,
  type CommunityTrail,
  type TrailMarker,
} from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { boundsOf, formatDistance, formatElevation, toLineString } from '@/lib/geo';
import { fetchGroups, setTrailGroups } from '@/lib/groups';
import { deleteMaintenance, fetchMaintenance, type MaintenanceEntry } from '@/lib/maintenance';
import { shareLink } from '@/lib/share-link';
import { formatDay, timeAgo } from '@/lib/time';
import { useLoader } from '@/lib/use-loader';
import { offlineTrail } from '@/lib/offline-maps';
import { useMyGroups } from '@/lib/use-my-groups';
import { errorMessage } from '@/lib/error-message';

const ISSUE_LABEL: Record<string, string> = { hazard: 'Hazard', blowdown: 'Downed tree', washout: 'Washout' };

/**
 * A shared trail: one in the viewer's groups, or a public one (which anyone can
 * open, signed in or not, without its notes, photos or work log). This is the
 * page share links open.
 */
export default function CommunityTrailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { ready, userId, isModerator } = useAuth();

  // With no signal, fall back to the copy saved with "Save map offline".
  const loadTrail = useCallback(async (): Promise<(CommunityTrail & { offlineSavedAt?: string }) | null> => {
    try {
      return await fetchCommunityTrail(id);
    } catch (e) {
      const saved = await offlineTrail(id);
      if (saved) return { ...saved.trail, offlineSavedAt: saved.savedAt };
      throw e;
    }
    // Signing in or out changes what this trail shows (or whether it can be seen at all).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, userId]);
  const trailQuery = useLoader(loadTrail);
  const loadMarkers = useCallback(
    (): Promise<TrailMarker[]> =>
      userId
        ? fetchTrailMarkers(id).catch(async (e) => {
            const saved = await offlineTrail(id);
            if (saved) return saved.markers;
            throw e;
          })
        : Promise.resolve([]),
    [id, userId],
  );
  const markersQuery = useLoader(loadMarkers);
  const loadAllGroups = useCallback(() => (userId ? fetchGroups() : Promise.resolve([])), [userId]);
  const allGroups = useLoader(loadAllGroups);
  const myGroups = useMyGroups();
  const loadWork = useCallback(
    (): Promise<MaintenanceEntry[]> => (userId ? fetchMaintenance(id) : Promise.resolve([])),
    [id, userId],
  );
  const workQuery = useLoader(loadWork);

  const [editingGroups, setEditingGroups] = useState<string[] | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [savingGroups, setSavingGroups] = useState(false);
  const [savingPublic, setSavingPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trail = trailQuery.data;
  const markers = markersQuery.data;

  const line = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString> | undefined>(
    () =>
      trail
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: { shared: true, status: trail.status },
                geometry: toLineString(trail.points),
              },
            ],
          }
        : undefined,
    [trail],
  );
  const markerData = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point, MarkerProps>>(
    () => ({
      type: 'FeatureCollection',
      features: (markers ?? []).map((m) => ({
        type: 'Feature',
        properties: { kind: m.kind, note_kind: m.note_kind, resolved: m.resolved_at != null },
        geometry: { type: 'Point', coordinates: [m.lon, m.lat] },
      })),
    }),
    [markers],
  );
  const bounds = useMemo(() => (trail ? boundsOf(trail.points) : null), [trail]);

  if (!ready || (trail === undefined && !trailQuery.error)) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!trail && !userId) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Trail' }} />
        <Text style={styles.message}>
          {trailQuery.error ??
            'This trail is only visible to the groups it’s shared with, or it was removed. Sign in to see it.'}
        </Text>
        <Pressable style={[styles.button, styles.primary]} onPress={() => router.push('/account')}>
          <Text style={styles.primaryText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }
  if (!trail) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Trail' }} />
        <Text style={styles.message}>
          {trailQuery.error ??
            'This trail isn’t shared with any of your groups, or it was removed. Ask whoever sent the link which group to join.'}
        </Text>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => router.push('/groups')}>
          <Text style={styles.secondaryText}>Groups</Text>
        </Pressable>
      </View>
    );
  }

  // A trail whose author deleted their account has no creator; a signed-out viewer has no id either.
  const isCreator = userId != null && userId === trail.created_by;
  const canDelete = isCreator || isModerator;
  // Not from the offline copy: the edit would have nowhere to go.
  const canEdit = (isCreator || isModerator) && !trail.offlineSavedAt;
  // Copies saved offline before public trails existed have no flag; those were all members' trails.
  const member = trail.viewer_is_member !== false;
  const groupName = new Map((allGroups.data ?? []).map((g) => [g.id, g.name]));
  const sharedWith = trail.group_ids.map((g) => groupName.get(g)).filter(Boolean) as string[];
  const openIssues = (markers ?? []).filter(
    (m) => m.kind === 'note' && m.note_kind && ISSUE_KINDS.includes(m.note_kind) && !m.resolved_at,
  );
  const now = markersQuery.loadedAt;
  const trailPhotos = (markers ?? [])
    .filter((m) => m.kind === 'photo' && m.storage_path)
    .map((m) => ({ id: m.id, storage_path: m.storage_path! }));

  const remove = async () => {
    const ok = await confirm(`Delete “${trail.name}”?`, 'It will be removed for every group it’s shared with.', 'Delete');
    if (!ok) return;
    try {
      await deleteCommunityTrail(trail.id);
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const saveGroups = async () => {
    if (!editingGroups) return;
    setSavingGroups(true);
    setError(null);
    try {
      await setTrailGroups(trail.id, editingGroups, trail.group_ids);
      setEditingGroups(null);
      await trailQuery.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSavingGroups(false);
    }
  };

  const clearIssue = async (note: TrailMarker) => {
    setError(null);
    try {
      await resolveNote(note.id);
      await Promise.all([markersQuery.reload(), trailQuery.reload()]);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const changePublic = async (makePublic: boolean) => {
    if (makePublic) {
      const ok = await confirm(
        `Make “${trail.name}” public?`,
        'Anyone with the link can see the trail, its map, details and status, even without signing in. ' +
          'Notes, photos and trail work stay with its groups.',
        'Make public',
      );
      if (!ok) return;
    }
    setSavingPublic(true);
    setError(null);
    try {
      await setTrailPublic(trail.id, makePublic);
      await trailQuery.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSavingPublic(false);
    }
  };

  const post = () => router.push({ pathname: '/post/[trailId]', params: { trailId: trail.id } });
  const logWork = () => router.push({ pathname: '/work/[trailId]', params: { trailId: trail.id } });

  const removeWork = async (entry: MaintenanceEntry) => {
    const ok = await confirm('Delete this work entry?', 'Its photos are deleted too.', 'Delete');
    if (!ok) return;
    setError(null);
    try {
      await deleteMaintenance(entry.id);
      await Promise.all([workQuery.reload(), trailQuery.reload()]);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const header = (
    <View style={styles.header}>
      <Stack.Screen options={{ title: trail.name }} />

      <View style={styles.mapWrap}>
        <TrailMap trails={line} markers={markerData} initialBounds={bounds} />
      </View>

      <View style={styles.card}>
        <TrailCover
          trailId={trail.id}
          coverId={trail.cover_photo_id ?? null}
          coverPath={trail.cover_photo_path ?? null}
          photos={trailPhotos}
          canEdit={canEdit}
          onChanged={trailQuery.reload}
        />
        <View style={styles.rowBetween}>
          <Text style={[styles.name, styles.flex]}>{trail.name}</Text>
          {canEdit && !editingDetails && (
            <Pressable onPress={() => setEditingDetails(true)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.muted}>
          Shared by {trail.created_by_name ?? 'a neighbor'} · {new Date(trail.created_at).toLocaleDateString()}
          {trail.kudos_count > 0 ? ` · 👍 ${trail.kudos_count}` : ''}
        </Text>
        <StatRow
          compact
          stats={[
            { label: 'Distance', value: formatDistance(trail.distance_m) },
            { label: 'Climb', value: formatElevation(trail.elevation_gain_m) },
            { label: 'Descent', value: formatElevation(trail.elevation_loss_m) },
            { label: 'Highest', value: formatElevation(trail.max_elevation_m) },
          ]}
        />
      </View>

      {trail.offlineSavedAt && (
        <View style={styles.offline}>
          <Text style={styles.offlineText}>
            No connection. Showing the copy saved on {new Date(trail.offlineSavedAt).toLocaleDateString()}.
          </Text>
        </View>
      )}

      <TrailStatusControl trail={trail} now={trailQuery.loadedAt} onChanged={trailQuery.reload} />

      {member ? (
        <View style={styles.row}>
          <Pressable style={[styles.button, styles.primary, styles.flex]} onPress={post} accessibilityRole="button">
            <Text style={styles.primaryText}>Add a note or photo</Text>
          </Pressable>
          <Pressable style={[styles.button, styles.primary, styles.flex]} onPress={logWork} accessibilityRole="button">
            <Text style={styles.primaryText}>Log trail work</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Public trail</Text>
          <Text style={styles.detail}>
            Anyone can see this trail. Condition reports, photos and trail work are shared only within the groups it
            belongs to.
          </Text>
          {!userId && (
            <Pressable onPress={() => router.push('/account')} accessibilityRole="link" hitSlop={8}>
              <Text style={styles.link}>Sign in to record and share your own trails</Text>
            </Pressable>
          )}
        </View>
      )}

      {openIssues.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Open issues</Text>
          {openIssues.map((n) => (
            <View key={n.id} style={styles.issue}>
              <View style={[styles.dot, { backgroundColor: NOTE_COLOR[n.note_kind ?? 'hazard'] }]} />
              <View style={styles.flex}>
                <Text style={styles.detail}>
                  <Text style={styles.bold}>{ISSUE_LABEL[n.note_kind ?? ''] ?? 'Issue'}</Text>
                  {n.body ? ` · ${n.body}` : ''}
                </Text>
                <Text style={styles.muted}>
                  {n.created_by_name ?? 'A neighbor'} · {timeAgo(n.created_at, now)}
                </Text>
              </View>
              <Pressable onPress={() => clearIssue(n)} style={styles.clear} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.clearText}>Mark cleared</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {editingDetails && (
        <TrailDetailsForm
          initial={{ name: trail.name, difficulty: trail.difficulty, description: trail.description }}
          onCancel={() => setEditingDetails(false)}
          onSave={async (details) => {
            await updateCommunityTrail(trail.id, details);
            setEditingDetails(false);
            await trailQuery.reload();
          }}
          note="Everyone in this trail’s groups sees the change."
        />
      )}

      <View style={styles.card}>
        {(trail.open_issue_count ?? 0) > 0 && (
          <Text style={styles.detail}>
            <Text style={styles.detailLabel}>Open issues </Text>
            <Text style={styles.warn}>{trail.open_issue_count}</Text>
          </Text>
        )}
        {member && (
          <Text style={styles.detail}>
            <Text style={styles.detailLabel}>Last maintained </Text>
            {trail.last_maintained_on ? formatDay(trail.last_maintained_on) : 'No work logged yet'}
          </Text>
        )}
        {trail.difficulty && (
          <Text style={styles.detail}>
            <Text style={styles.detailLabel}>Difficulty </Text>
            {DIFFICULTY_LABEL[trail.difficulty]}
          </Text>
        )}
        {trail.description && <Text style={styles.description}>{trail.description}</Text>}
      </View>

      {member && (
        <MaintenanceHistory
          entries={workQuery.data}
          viewerId={userId}
          isModerator={isModerator}
          onDelete={removeWork}
        />
      )}

      <OfflineSaveButton trail={trail} snapshot={{ trail, markers: markers ?? [] }} />

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Elevation</Text>
        <ElevationProfile points={trail.points} />
        <ElevationSource
          source={trail.elevation_source}
          onCorrect={
            canEdit
              ? async () => {
                  await correctCommunityTrailElevation(trail);
                  await trailQuery.reload();
                }
              : undefined
          }
        />
      </View>

      {(member || canEdit) && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Shared with</Text>
            {isCreator && editingGroups == null && (
              <Pressable
                onPress={() =>
                  setEditingGroups(trail.group_ids.filter((g) => myGroups.data?.some((mine) => mine.id === g)))
                }
                accessibilityRole="button"
                hitSlop={8}>
                <Text style={styles.link}>Change</Text>
              </Pressable>
            )}
          </View>
          {editingGroups == null ? (
            <Text style={styles.detail}>
              {sharedWith.length
                ? sharedWith.join(', ')
                : isCreator
                  ? 'No groups yet. Only you can see this trail.'
                  : '—'}
            </Text>
          ) : (
            <>
              <GroupPicker
                groups={myGroups.data}
                error={myGroups.error}
                selected={editingGroups}
                onChange={setEditingGroups}
              />
              <View style={styles.row}>
                <Pressable
                  style={[styles.button, styles.secondary, styles.flex]}
                  onPress={() => setEditingGroups(null)}
                  accessibilityRole="button">
                  <Text style={styles.secondaryText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.button, styles.primary, styles.flex, savingGroups && styles.disabled]}
                  onPress={saveGroups}
                  disabled={savingGroups}
                  accessibilityRole="button">
                  {savingGroups ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save</Text>}
                </Pressable>
              </View>
            </>
          )}
          {canEdit ? (
            <View style={[styles.rowBetween, styles.publicRow]}>
              <View style={styles.flex}>
                <Text style={styles.detail}>Public</Text>
                <Text style={styles.muted}>
                  Anyone with the link can see the trail and its status, even without signing in. Reports, photos and
                  trail work stay with its groups.
                </Text>
              </View>
              <Switch
                value={trail.is_public}
                onValueChange={changePublic}
                disabled={savingPublic}
                trackColor={{ true: COLORS.forest }}
                accessibilityLabel="Public"
              />
            </View>
          ) : (
            trail.is_public && <Text style={styles.muted}>Also public: anyone with the link can see the trail.</Text>
          )}
        </View>
      )}

      <View style={styles.row}>
        <Pressable
          style={[styles.button, styles.secondary, styles.flex]}
          onPress={() => shareLink(trail.name, trailLink(trail.id))}
          accessibilityRole="button">
          <Text style={styles.secondaryText}>Send link</Text>
        </Pressable>
        {canDelete && (
          <Pressable style={[styles.button, styles.secondary, styles.flex]} onPress={remove} accessibilityRole="button">
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.fine}>
        {trail.is_public
          ? 'Anyone with the link can open this trail.'
          : 'Links only open for members of the groups this trail is shared with.'}
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}

      {member && <Text style={styles.sectionHeading}>Recent activity</Text>}
    </View>
  );

  // Recent activity is group-only, like the notes and photos in it.
  if (!member) return <ScrollView contentContainerStyle={styles.page}>{header}</ScrollView>;
  return <FeedList trailId={trail.id} header={header} emptyText="No reports on this trail yet." />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  header: { gap: 14, marginBottom: 2 },
  page: { padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' },
  publicRow: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border, gap: 12 },
  mapWrap: { height: 300, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 6, borderWidth: 1, borderColor: COLORS.border },
  name: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
  sectionTitle: { fontWeight: '700', color: COLORS.ink, marginBottom: 4 },
  sectionHeading: { fontSize: 17, fontWeight: '700', color: COLORS.ink, marginTop: 6 },
  detail: { color: COLORS.ink, lineHeight: 20 },
  detailLabel: { color: COLORS.muted },
  bold: { fontWeight: '700' },
  warn: { color: COLORS.record, fontWeight: '700' },
  description: { color: COLORS.ink, marginTop: 6, lineHeight: 20 },
  muted: { color: COLORS.muted, fontSize: 13 },
  message: { color: COLORS.ink, textAlign: 'center', maxWidth: 420, lineHeight: 21 },
  fine: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
  issue: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  clear: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border },
  clearText: { color: COLORS.forest, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: COLORS.forest, fontWeight: '700' },
  button: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  deleteText: { color: COLORS.record, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.6 },
  error: { color: COLORS.record },
  offline: { backgroundColor: '#fdf1dc', borderRadius: 10, padding: 12 },
  offlineText: { color: COLORS.ink },
});
