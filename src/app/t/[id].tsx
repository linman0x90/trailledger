import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { DIFFICULTY_LABEL } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { FeedList } from '@/components/feed-list';
import { StatRow } from '@/components/stat-row';
import { TrailMap } from '@/components/trail-map';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { deleteCommunityTrail, fetchCommunityTrail, trailLink, type CommunityTrail } from '@/lib/community';
import { confirm } from '@/lib/confirm';
import { boundsOf, formatDistance, formatElevation, toLineString } from '@/lib/geo';
import { shareLink } from '@/lib/share-link';
import { formatDay } from '@/lib/time';

const STATUS_LABEL = { open: 'Open', caution: 'Use caution', closed: 'Closed' } as const;

/** A trail shared with the community. This is the page share links open. */
export default function CommunityTrailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { userId, isModerator } = useAuth();
  const [trail, setTrail] = useState<CommunityTrail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchCommunityTrail(id)
      .then((t) => !cancelled && setTrail(t))
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setTrail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const line = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString> | undefined>(
    () =>
      trail
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { shared: true }, geometry: toLineString(trail.points) }] }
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
        <Stack.Screen options={{ title: 'Trail' }} />
        <Text style={styles.muted}>{error ?? 'This trail was not found. It may have been removed.'}</Text>
      </View>
    );
  }

  const canDelete = userId != null && (userId === trail.created_by || isModerator);
  const remove = async () => {
    const ok = await confirm(`Delete “${trail.name}”?`, 'It will be removed for everyone.', 'Delete');
    if (!ok) return;
    try {
      await deleteCommunityTrail(trail.id);
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const header = (
    <View style={styles.header}>
      <Stack.Screen options={{ title: trail.name }} />

      <View style={styles.mapWrap}>
        <TrailMap trails={line} initialBounds={boundsOf(trail.points)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.name}>{trail.name}</Text>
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

      <View style={styles.card}>
        <Text style={styles.detail}>
          <Text style={styles.detailLabel}>Status </Text>
          <Text style={trail.status !== 'open' && styles.warn}>{STATUS_LABEL[trail.status]}</Text>
          {trail.open_issue_count > 0 &&
            ` · ${trail.open_issue_count} open ${trail.open_issue_count === 1 ? 'issue' : 'issues'}`}
        </Text>
        <Text style={styles.detail}>
          <Text style={styles.detailLabel}>Last maintained </Text>
          {trail.last_maintained_on ? formatDay(trail.last_maintained_on) : 'No work logged yet'}
        </Text>
        {trail.difficulty && (
          <Text style={styles.detail}>
            <Text style={styles.detailLabel}>Difficulty </Text>
            {DIFFICULTY_LABEL[trail.difficulty]}
          </Text>
        )}
        {trail.description && <Text style={styles.description}>{trail.description}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Elevation</Text>
        <ElevationProfile points={trail.points} />
      </View>

      <View style={styles.actions}>
        <Pressable
          style={[styles.button, styles.primary]}
          onPress={() => shareLink(trail.name, trailLink(trail.id))}
          accessibilityRole="button">
          <Text style={styles.primaryText}>Share link</Text>
        </Pressable>
        {canDelete && (
          <Pressable style={[styles.button, styles.secondary]} onPress={remove} accessibilityRole="button">
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
        )}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.sectionHeading}>Recent activity</Text>
    </View>
  );

  return <FeedList trailId={trail.id} header={header} emptyText="No reports on this trail yet." />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { gap: 14, marginBottom: 2 },
  mapWrap: { height: 300, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 6, borderWidth: 1, borderColor: COLORS.border },
  name: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
  sectionTitle: { fontWeight: '700', color: COLORS.ink, marginBottom: 4 },
  sectionHeading: { fontSize: 17, fontWeight: '700', color: COLORS.ink, marginTop: 6 },
  detail: { color: COLORS.ink },
  detailLabel: { color: COLORS.muted },
  warn: { color: COLORS.record, fontWeight: '700' },
  description: { color: COLORS.ink, marginTop: 6, lineHeight: 20 },
  muted: { color: COLORS.muted, fontSize: 13, marginBottom: 6 },
  actions: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  deleteText: { color: COLORS.record, fontWeight: '700', fontSize: 16 },
  error: { color: COLORS.record },
});
