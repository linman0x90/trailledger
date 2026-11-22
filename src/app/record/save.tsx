import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { DifficultyPicker } from '@/components/difficulty-picker';
import { ElevationProfile } from '@/components/elevation-profile';
import { StatRow } from '@/components/stat-row';
import { COLORS } from '@/constants/colors';
import { confirm } from '@/lib/confirm';
import { formatDistance, formatDuration, formatElevation, trackStats, type TrackPoint } from '@/lib/geo';
import { stopRecording } from '@/lib/recording/recorder';
import { trackStore } from '@/lib/recording/store';
import type { Difficulty } from '@/lib/recording/types';

export default function SaveTrailScreen() {
  const router = useRouter();
  const [points, setPoints] = useState<TrackPoint[] | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([trackStore.getActivePoints(), trackStore.getActiveStartedAt()]).then(([p, s]) => {
      setPoints(p);
      setStartedAt(s);
    });
  }, []);

  const stats = useMemo(() => trackStats(points ?? []), [points]);
  const tooShort = (points?.length ?? 0) < 2;
  const canSave = !tooShort && name.trim().length > 0 && !saving;

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const save = async () => {
    if (!points || !canSave) return;
    setSaving(true);
    const id = randomUUID();
    await trackStore.saveLocalTrail({
      id,
      name: name.trim(),
      difficulty,
      description: description.trim() || null,
      points,
      stats,
      recordedAt: startedAt ?? points[0].t,
      createdAt: Date.now(),
      syncStatus: 'pending',
      remoteId: null,
    });
    await trackStore.clearActive();
    router.replace({ pathname: '/trails/[id]', params: { id } });
  };

  const discard = async () => {
    const ok = await confirm('Discard this recording?', 'The track will be deleted from this device.', 'Discard');
    if (!ok) return;
    await stopRecording();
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
        <View style={styles.card}>
          <StatRow
            compact
            stats={[
              { label: 'Distance', value: formatDistance(stats.distanceM) },
              { label: 'Time', value: formatDuration(startedAt ? points.at(-1)!.t - startedAt : stats.durationMs) },
              { label: 'Climb', value: formatElevation(stats.elevationGainM) },
              { label: 'Descent', value: formatElevation(stats.elevationLossM) },
            ]}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Elevation</Text>
          <ElevationProfile points={points} />
        </View>

        {tooShort ? (
          <Text style={styles.warning}>
            Not enough GPS points were recorded to save a trail. Try recording outdoors with a clear view of the sky.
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
          <Text style={styles.dangerText}>Discard recording</Text>
        </Pressable>
        <Text style={styles.footnote}>
          Saved on this device. Trails will be shared with neighbors once sign-in is available.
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
  footnote: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
});
