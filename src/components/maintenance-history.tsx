import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { describeWork, type MaintenanceEntry } from '@/lib/maintenance';
import { formatDay } from '@/lib/time';

const COLLAPSED = 3;

type Props = {
  entries: MaintenanceEntry[] | undefined;
  viewerId: string | null;
  isModerator: boolean;
  onDelete: (entry: MaintenanceEntry) => void;
};

/** A trail's work log, newest first, with running hours. */
export function MaintenanceHistory({ entries, viewerId, isModerator, onDelete }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!entries) return null;

  const totalHours = entries.reduce((sum, e) => sum + (e.hours ?? 0), 0);
  const shown = expanded ? entries : entries.slice(0, COLLAPSED);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Trail work</Text>
        {entries.length > 0 && (
          <Text style={styles.muted}>
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            {totalHours > 0 ? ` · ${formatHours(totalHours)} volunteered` : ''}
          </Text>
        )}
      </View>

      {entries.length === 0 && <Text style={styles.muted}>No work logged yet.</Text>}

      {shown.map((e) => (
        <View key={e.id} style={styles.entry}>
          <Text style={styles.what}>{describeWork(e.work_types)}</Text>
          <Text style={styles.muted}>
            {formatDay(e.performed_on)}
            {e.hours ? ` · ${formatHours(e.hours)}` : ''} · {e.profile?.display_name ?? 'A neighbor'}
            {e.crew ? ` with ${e.crew}` : ''}
          </Text>
          {e.description ? <Text style={styles.body}>{e.description}</Text> : null}
          {e.photos.some((p) => p.url) && (
            <View style={styles.photos}>
              {e.photos.map((p) =>
                p.url ? (
                  <Image
                    key={p.storage_path}
                    source={{ uri: p.url, cacheKey: p.storage_path }}
                    style={styles.photo}
                    contentFit="cover"
                    accessibilityLabel="Trail work photo"
                  />
                ) : null,
              )}
            </View>
          )}
          {((viewerId != null && e.created_by === viewerId) || isModerator) && (
            <Pressable onPress={() => onDelete(e)} accessibilityRole="button" hitSlop={6} style={styles.delete}>
              <Text style={styles.deleteText}>Delete</Text>
            </Pressable>
          )}
        </View>
      ))}

      {entries.length > COLLAPSED && (
        <Pressable onPress={() => setExpanded(!expanded)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>{expanded ? 'Show less' : `Show all ${entries.length}`}</Text>
        </Pressable>
      )}
    </View>
  );
}

function formatHours(h: number) {
  const n = Math.round(h * 10) / 10;
  return `${n} ${n === 1 ? 'hr' : 'hrs'}`;
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 },
  title: { fontWeight: '700', color: COLORS.ink },
  muted: { color: COLORS.muted, fontSize: 13 },
  entry: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, gap: 3 },
  what: { color: COLORS.ink, fontWeight: '700' },
  body: { color: COLORS.ink, lineHeight: 20, marginTop: 2 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  photo: { width: 84, height: 84, borderRadius: 8, backgroundColor: '#eee' },
  delete: { alignSelf: 'flex-start', marginTop: 2 },
  deleteText: { color: COLORS.record, fontSize: 12, fontWeight: '600' },
  link: { color: COLORS.forest, fontWeight: '700' },
});
