import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { setTrailStatus, TRAIL_STATUS_LABEL, type CommunityTrail, type TrailStatus } from '@/lib/community';
import { errorMessage } from '@/lib/error-message';
import { timeAgo } from '@/lib/time';

import { CAUTION_COLOR, CLOSED_COLOR } from './trail-map-types';

const STATUSES: TrailStatus[] = ['open', 'caution', 'closed'];
const STATUS_COLOR: Record<TrailStatus, string> = { open: COLORS.moss, caution: CAUTION_COLOR, closed: CLOSED_COLOR };
const STATUS_HINT: Record<TrailStatus, string> = {
  open: 'Anything to know? (optional)',
  caution: 'What to watch for, e.g. Wasp nest near the bridge',
  closed: 'Why, e.g. Bridge out at mile 2',
};

type Props = {
  trail: Pick<
    CommunityTrail,
    'id' | 'status' | 'status_note' | 'status_changed_at' | 'status_changed_by_name' | 'viewer_can_set_status'
  >;
  /** For "3d ago"; passed in so render stays pure. */
  now: number;
  onChanged: () => void;
};

/** Shows whether a trail is open, and lets its creator, group owners and moderators change that. */
export function TrailStatusControl({ trail, now, onChanged }: Props) {
  const [editing, setEditing] = useState<{ status: TrailStatus; note: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await setTrailStatus(trail.id, editing.status, editing.note);
      setEditing(null);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Trail status</Text>
        <View style={styles.segments} accessibilityRole="radiogroup">
          {STATUSES.map((s) => {
            const on = editing.status === s;
            return (
              <Pressable
                key={s}
                onPress={() => setEditing({ ...editing, status: s })}
                style={[styles.segment, on && { backgroundColor: STATUS_COLOR[s], borderColor: STATUS_COLOR[s] }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}>
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{TRAIL_STATUS_LABEL[s]}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={editing.note}
          onChangeText={(note) => setEditing({ ...editing, note })}
          placeholder={STATUS_HINT[editing.status]}
          placeholderTextColor="#9b968b"
          style={styles.input}
          maxLength={280}
        />
        {error && <Text style={styles.error}>{error}</Text>}
        <View style={styles.row}>
          <Pressable style={[styles.button, styles.secondary]} onPress={() => setEditing(null)} accessibilityRole="button">
            <Text style={styles.secondaryText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.button, styles.primary, saving && styles.disabled]}
            onPress={save}
            disabled={saving}
            accessibilityRole="button">
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save</Text>}
          </Pressable>
        </View>
        <Text style={styles.muted}>Members of this trail’s groups see the change in Recent activity.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, trail.status !== 'open' && { borderColor: STATUS_COLOR[trail.status], borderWidth: 2 }]}>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: STATUS_COLOR[trail.status] }]}>
          <Text style={styles.badgeText}>{TRAIL_STATUS_LABEL[trail.status]}</Text>
        </View>
        {trail.viewer_can_set_status && (
          <Pressable
            onPress={() => setEditing({ status: trail.status, note: trail.status_note ?? '' })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Change trail status">
            <Text style={styles.link}>Change</Text>
          </Pressable>
        )}
      </View>
      {trail.status_note ? <Text style={styles.note}>{trail.status_note}</Text> : null}
      {trail.status_changed_at && (
        <Text style={styles.muted}>
          Set by {trail.status_changed_by_name ?? 'a neighbor'} · {timeAgo(trail.status_changed_at, now)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: COLORS.border },
  title: { fontWeight: '700', color: COLORS.ink },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  note: { color: COLORS.ink, fontSize: 15, lineHeight: 21 },
  muted: { color: COLORS.muted, fontSize: 12 },
  link: { color: COLORS.forest, fontWeight: '700' },
  segments: { flexDirection: 'row', gap: 6 },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  segmentText: { color: COLORS.ink, fontWeight: '700', fontSize: 13 },
  segmentTextOn: { color: '#fff' },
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
  row: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.6 },
  error: { color: COLORS.record },
});
