import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import type { FeedItem, FeedPhoto, NoteKind } from '@/lib/community';
import { formatDistance, formatElevation } from '@/lib/geo';
import { describeWork } from '@/lib/work-types';
import { formatDay, timeAgo } from '@/lib/time';

import { Avatar } from './avatar';
import { DIFFICULTY_LABEL } from './difficulty-picker';

const NOTE_LABEL: Record<NoteKind, string> = {
  general: 'note',
  hazard: 'hazard',
  blowdown: 'downed tree',
  washout: 'washout',
  wildlife: 'wildlife sighting',
  water: 'water source',
  viewpoint: 'viewpoint',
};

const NOTE_VERB: Record<NoteKind, string> = {
  general: 'left a note',
  hazard: 'reported a hazard',
  blowdown: 'reported a downed tree',
  washout: 'reported a washout',
  wildlife: 'spotted wildlife',
  water: 'noted a water source',
  viewpoint: 'shared a viewpoint',
};

function headline(item: FeedItem): string {
  const noteKind = item.details.note_kind ?? 'general';
  switch (item.kind) {
    case 'trail':
      return 'shared a trail';
    case 'note':
      return NOTE_VERB[noteKind];
    case 'note_resolved':
      return noteKind === 'blowdown' ? 'cleared a downed tree' : `marked a ${NOTE_LABEL[noteKind]} resolved`;
    case 'maintenance':
      return 'logged trail work';
    case 'photo':
      return 'added a photo';
    case 'status':
      return item.details.status === 'open'
        ? 'reopened'
        : item.details.status === 'closed'
          ? 'closed'
          : 'marked “use caution” on';
  }
}

function summary(item: FeedItem): string | null {
  const d = item.details;
  if (item.kind === 'trail') {
    const parts = [formatDistance(d.distance_m ?? 0), `${formatElevation(d.elevation_gain_m ?? 0)} climb`];
    if (d.difficulty) parts.push(DIFFICULTY_LABEL[d.difficulty]);
    return parts.join(' · ');
  }
  if (item.kind === 'maintenance') {
    const parts = [describeWork(d.work_types ?? [])];
    if (d.hours) parts.push(`${d.hours} hr`);
    if (d.performed_on) parts.push(formatDay(d.performed_on));
    return parts.join(' · ');
  }
  return null;
}

type Props = {
  item: FeedItem;
  /** Time the feed was fetched, for "3h ago" labels. */
  now: number;
  viewerId: string | null;
  onThanks: (item: FeedItem) => void;
  /** Hide the trail name when the feed is already on that trail's page. */
  hideTrail?: boolean;
};

export function FeedCard({ item, now, viewerId, onThanks, hideTrail = false }: Props) {
  const router = useRouter();
  const openTrail = item.trail_id
    ? () => router.push({ pathname: '/t/[id]', params: { id: item.trail_id! } })
    : undefined;
  const isOwn = viewerId != null && viewerId === item.actor_id;
  const line = summary(item);
  const photos: FeedPhoto[] =
    item.kind === 'photo' && item.details.storage_path
      ? [{ storage_path: item.details.storage_path, width: item.details.width ?? null, height: item.details.height ?? null, url: item.details.url }]
      : item.kind === 'note' || item.kind === 'maintenance' || item.kind === 'trail'
        ? (item.details.photos ?? [])
        : [];
  const resolved = item.kind === 'note' && item.details.resolved;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Avatar name={item.actor_name} url={item.actor_avatar_url} />
        <View style={styles.headerText}>
          <Text style={styles.who}>
            <Text style={styles.name}>{item.actor_name ?? 'A neighbor'}</Text> {headline(item)}
            {item.kind === 'status' && (hideTrail || !item.trail_name) ? ' the trail' : null}
            {!hideTrail && item.trail_name && item.kind !== 'trail' ? (
              <Text>
                {item.kind === 'status' ? ' ' : ' on '}
                <Text style={styles.link} onPress={openTrail}>
                  {item.trail_name}
                </Text>
              </Text>
            ) : null}
          </Text>
          <Text style={styles.when}>{timeAgo(item.created_at, now)}</Text>
        </View>
      </View>

      {item.kind === 'trail' && item.title && (
        <Pressable onPress={openTrail} accessibilityRole="link">
          <Text style={styles.trailName}>{item.title}</Text>
        </Pressable>
      )}
      {line && <Text style={styles.summary}>{line}</Text>}
      {item.body && (
        <Text style={[styles.body, item.kind === 'note_resolved' && styles.quoted]} numberOfLines={item.kind === 'trail' ? 3 : 6}>
          {item.body}
        </Text>
      )}
      {photos.length === 1 && photos[0].url && (
        <Image
          source={{ uri: photos[0].url, cacheKey: photos[0].storage_path }}
          style={[styles.photo, { aspectRatio: photos[0].width && photos[0].height ? photos[0].width / photos[0].height : 4 / 3 }]}
          contentFit="cover"
          accessibilityLabel={item.body ?? 'Trail photo'}
        />
      )}
      {photos.length > 1 && (
        <View style={styles.grid}>
          {photos.map((p) =>
            p.url ? (
              <Image
                key={p.storage_path}
                source={{ uri: p.url, cacheKey: p.storage_path }}
                style={styles.gridPhoto}
                contentFit="cover"
                accessibilityLabel="Trail photo"
              />
            ) : null,
          )}
        </View>
      )}
      {resolved && <Text style={styles.resolved}>✓ Resolved</Text>}

      <View style={styles.footer}>
        {isOwn ? (
          <Text style={styles.thanksCount}>
            {item.kudos_count > 0 ? `👍 ${item.kudos_count} thanks` : ''}
          </Text>
        ) : (
          <Pressable
            onPress={() => onThanks(item)}
            style={[styles.thanks, item.viewer_gave_kudos && styles.thanksGiven]}
            accessibilityRole="button"
            accessibilityState={{ selected: item.viewer_gave_kudos }}
            accessibilityLabel={item.viewer_gave_kudos ? 'Take back thanks' : 'Say thanks'}>
            <Text style={[styles.thanksText, item.viewer_gave_kudos && styles.thanksTextGiven]}>
              👍 Thanks{item.kudos_count > 0 ? ` · ${item.kudos_count}` : ''}
            </Text>
          </Pressable>
        )}
        {openTrail && !hideTrail && (
          <Pressable onPress={openTrail} accessibilityRole="link" hitSlop={8}>
            <Text style={styles.link}>View trail ›</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  header: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  headerText: { flex: 1 },
  who: { color: COLORS.ink, lineHeight: 20 },
  name: { fontWeight: '700' },
  when: { color: COLORS.muted, fontSize: 12, marginTop: 1 },
  trailName: { fontSize: 17, fontWeight: '700', color: COLORS.forest },
  summary: { color: COLORS.ink },
  body: { color: COLORS.ink, lineHeight: 20 },
  quoted: { color: COLORS.muted, fontStyle: 'italic' },
  photo: { width: '100%', borderRadius: 10, backgroundColor: '#eee' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  gridPhoto: { width: '49%', aspectRatio: 1, borderRadius: 8, backgroundColor: '#eee' },
  resolved: { color: COLORS.moss, fontWeight: '600', fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  thanks: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  thanksGiven: { backgroundColor: '#e3efe0', borderColor: '#bcd5b5' },
  thanksText: { color: COLORS.muted, fontWeight: '600', fontSize: 13 },
  thanksTextGiven: { color: COLORS.forest },
  thanksCount: { color: COLORS.muted, fontSize: 13 },
  link: { color: COLORS.forest, fontWeight: '600' },
});
