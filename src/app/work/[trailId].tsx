import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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

import { PhotoAttach } from '@/components/photo-attach';
import { NOTE_COLOR } from '@/components/trail-map-types';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import {
  fetchCommunityTrail,
  fetchTrailMarkers,
  ISSUE_KINDS,
  type CommunityTrail,
  type Spot,
  type TrailMarker,
} from '@/lib/community';
import { nearestPoint } from '@/lib/geo';
import { logMaintenance, parseHours, WORK_TYPES, type WorkType } from '@/lib/maintenance';
import { getDevicePosition, type PickedPhoto } from '@/lib/pick-photos';
import { addDays, formatDay, localDay } from '@/lib/time';
import { errorMessage } from '@/lib/error-message';

const ISSUE_LABEL: Record<string, string> = { hazard: 'Hazard', blowdown: 'Downed tree', washout: 'Washout' };
const NEAR_TRAIL_M = 300;

/** Log a day of trail work: what was done, how long, who helped, photos, and which reported issues it fixed. */
export default function LogWorkScreen() {
  const { trailId } = useLocalSearchParams<{ trailId: string }>();
  const router = useRouter();
  const { ready, userId } = useAuth();

  const [trail, setTrail] = useState<CommunityTrail | null>();
  const [issues, setIssues] = useState<TrailMarker[]>([]);
  const [today] = useState(() => localDay(new Date()));
  const [day, setDay] = useState(today);
  const [types, setTypes] = useState<WorkType[]>([]);
  const [hours, setHours] = useState('');
  const [crew, setCrew] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [clear, setClear] = useState<string[]>([]);
  const [spot, setSpot] = useState<{ spot: Spot; fromDevice: boolean } | null>(null);
  const [busy, setBusy] = useState<'photos' | 'saving' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const [t, markers] = await Promise.all([fetchCommunityTrail(trailId), fetchTrailMarkers(trailId)]);
        if (cancelled) return;
        setTrail(t);
        setIssues(
          markers.filter((m) => m.kind === 'note' && m.note_kind && ISSUE_KINDS.includes(m.note_kind) && !m.resolved_at),
        );
        if (!t?.points.length) return;
        const middle = t.points[Math.floor(t.points.length / 2)];
        setSpot({ spot: { lat: middle.lat, lon: middle.lon, ele: middle.ele }, fromDevice: false });

        // Photos without GPS go where you're standing, if that's on the trail.
        const here = await getDevicePosition();
        const near = here && nearestPoint(t.points, here);
        if (!cancelled && here && near && near.distanceM <= NEAR_TRAIL_M) {
          setSpot({ spot: { ...here, ele: near.point.ele ?? here.ele }, fromDevice: true });
        }
      } catch (e) {
        if (!cancelled) {
          setError(errorMessage(e));
          setTrail(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [trailId, userId]);

  if (ready && !userId) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Sign in to add to this trail.</Text>
      </View>
    );
  }
  if (trail === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!trail || !userId) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{error ?? 'This trail isn’t available. Sign in and join one of its groups.'}</Text>
      </View>
    );
  }

  const parsedHours = parseHours(hours);
  const hoursInvalid = Number.isNaN(parsedHours);
  const canSave = busy == null && spot != null && !hoursInvalid && (types.length > 0 || description.trim().length > 0);

  const toggleType = (t: WorkType) => setTypes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const toggleClear = (id: string) => setClear((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const save = async () => {
    if (!spot) return;
    setBusy('saving');
    setError(null);
    try {
      await logMaintenance(userId, {
        trailId: trail.id,
        performedOn: day,
        workTypes: types,
        hours: parsedHours,
        crew,
        description,
        photos,
        spot: spot.spot,
        spotFromDevice: spot.fromDevice,
        clearNoteIds: clear,
      });
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/t/[id]', params: { id: trail.id } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  const dayLabel = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : formatDay(day);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: `Work on ${trail.name}` }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.label}>When</Text>
          <View style={styles.stepper}>
            <Pressable
              onPress={() => setDay(addDays(day, -1))}
              style={styles.step}
              accessibilityRole="button"
              accessibilityLabel="Day before"
              hitSlop={6}>
              <Text style={styles.stepText}>‹</Text>
            </Pressable>
            <Text style={styles.day}>{dayLabel}</Text>
            <Pressable
              onPress={() => setDay(addDays(day, 1))}
              disabled={day >= today}
              style={[styles.step, day >= today && styles.disabled]}
              accessibilityRole="button"
              accessibilityLabel="Day after"
              hitSlop={6}>
              <Text style={styles.stepText}>›</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>What got done</Text>
          <View style={styles.chips}>
            {WORK_TYPES.map((w) => {
              const on = types.includes(w.key);
              return (
                <Pressable
                  key={w.key}
                  onPress={() => toggleType(w.key)}
                  style={[styles.chip, on && styles.chipOn]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {on ? '✓ ' : ''}
                    {w.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.row}>
            <View style={styles.hoursCol}>
              <Text style={styles.label}>Hours</Text>
              <TextInput
                value={hours}
                onChangeText={setHours}
                placeholder="e.g. 3"
                placeholderTextColor="#9b968b"
                keyboardType="decimal-pad"
                style={[styles.input, hoursInvalid && styles.inputError]}
                maxLength={6}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.label}>Who helped</Text>
              <TextInput
                value={crew}
                onChangeText={setCrew}
                placeholder="Optional"
                placeholderTextColor="#9b968b"
                style={styles.input}
                maxLength={200}
              />
            </View>
          </View>
          {hoursInvalid && <Text style={styles.error}>Hours should be a number, like 2 or 1.5.</Text>}
          <Text style={styles.hint}>Total person-hours, if several people worked.</Text>

          <Text style={styles.label}>Notes</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="e.g. Bucked the big fir past the creek, brushed the upper switchbacks"
            placeholderTextColor="#9b968b"
            style={[styles.input, styles.multiline]}
            multiline
            maxLength={4000}
          />

          <Text style={styles.label}>Photos</Text>
          <PhotoAttach
            photos={photos}
            onChange={setPhotos}
            onError={setError}
            onBusyChange={(picking) => setBusy(picking ? 'photos' : null)}
            disabled={busy === 'saving'}
          />
        </View>

        {issues.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.label}>Did this clear any reported issues?</Text>
            {issues.map((n) => {
              const on = clear.includes(n.id);
              return (
                <Pressable
                  key={n.id}
                  onPress={() => toggleClear(n.id)}
                  style={styles.issue}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}>
                  <View style={[styles.box, on && styles.boxOn]}>{on && <Text style={styles.tick}>✓</Text>}</View>
                  <View style={[styles.dot, { backgroundColor: NOTE_COLOR[n.note_kind ?? 'hazard'] }]} />
                  <Text style={[styles.flex, styles.issueText]} numberOfLines={2}>
                    <Text style={styles.bold}>{ISSUE_LABEL[n.note_kind ?? ''] ?? 'Issue'}</Text>
                    {n.body ? ` · ${n.body}` : ''}
                  </Text>
                </Pressable>
              );
            })}
            <Text style={styles.hint}>Ticked issues are marked cleared when you save.</Text>
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.button, !canSave && styles.disabled]}
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button">
          {busy === 'saving' ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save work</Text>}
        </Pressable>
        <Text style={styles.hint}>Updates the trail’s “last maintained” date. Your groups will see it in Recent activity.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 10, borderWidth: 1, borderColor: COLORS.border },
  label: { fontWeight: '600', color: COLORS.ink, marginTop: 2 },
  hint: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
  muted: { color: COLORS.muted, textAlign: 'center' },
  bold: { fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  step: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  stepText: { color: COLORS.forest, fontSize: 22, fontWeight: '700', lineHeight: 24 },
  day: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: COLORS.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  chipOn: { backgroundColor: '#e3efe0', borderColor: COLORS.moss },
  chipText: { color: COLORS.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: COLORS.forest },
  row: { flexDirection: 'row', gap: 10 },
  hoursCol: { width: 100 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.ink,
    backgroundColor: '#fff',
    marginTop: 4,
  },
  inputError: { borderColor: COLORS.record },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  issue: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  issueText: { color: COLORS.ink },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  boxOn: { backgroundColor: COLORS.moss, borderColor: COLORS.moss },
  tick: { color: '#fff', fontWeight: '800', fontSize: 14, lineHeight: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  button: { backgroundColor: COLORS.forest, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.45 },
  error: { color: COLORS.record },
});
