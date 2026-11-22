import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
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

import { NOTE_COLOR } from '@/components/trail-map-types';
import { TrailMap } from '@/components/trail-map';
import { COLORS } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { fetchCommunityTrail, publishPost, type CommunityTrail, type NoteKind, type Spot } from '@/lib/community';
import { boundsOf, nearestPoint, toLineString } from '@/lib/geo';
import { getDevicePosition, pickPhotos, type PickedPhoto } from '@/lib/pick-photos';

const MAX_PHOTOS = 4;
/** Use the phone's position for the pin only if it's this close to the trail. */
const NEAR_TRAIL_M = 300;

const NOTE_KINDS: { kind: NoteKind; label: string }[] = [
  { kind: 'general', label: 'Note' },
  { kind: 'hazard', label: 'Hazard' },
  { kind: 'blowdown', label: 'Downed tree' },
  { kind: 'washout', label: 'Washout' },
  { kind: 'wildlife', label: 'Wildlife' },
  { kind: 'water', label: 'Water' },
  { kind: 'viewpoint', label: 'Viewpoint' },
];

type Pin = { spot: Spot; source: 'trail' | 'device' | 'photo' | 'manual' };

const PIN_HINT: Record<Pin['source'], string> = {
  trail: 'Pin is on the middle of the trail. Tap the map to put it where this is.',
  device: 'Pin is where you are now. Tap the map to move it.',
  photo: 'Pin is where the photo was taken. Tap the map to move it.',
  manual: 'Tap the map to move the pin.',
};

/** Add a note (trail report) and/or photos to a shared trail. */
export default function PostScreen() {
  const { trailId, kind: kindParam } = useLocalSearchParams<{ trailId: string; kind?: NoteKind }>();
  const router = useRouter();
  const { userId } = useAuth();
  const [trail, setTrail] = useState<CommunityTrail | null>();
  const [kind, setKind] = useState<NoteKind>(kindParam ?? 'general');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [pin, setPin] = useState<Pin | null>(null);
  const [busy, setBusy] = useState<'photos' | 'posting' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await fetchCommunityTrail(trailId);
        if (cancelled) return;
        setTrail(t);
        if (!t?.points.length) return;
        const middle = t.points[Math.floor(t.points.length / 2)];
        setPin((current) => current ?? { spot: { lat: middle.lat, lon: middle.lon, ele: null }, source: 'trail' });

        const here = await getDevicePosition();
        const near = here && nearestPoint(t.points, here);
        if (cancelled || !here || !near || near.distanceM > NEAR_TRAIL_M) return;
        setPin((current) => (!current || current.source === 'trail' ? { spot: here, source: 'device' } : current));
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setTrail(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [trailId]);

  const line = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString> | undefined>(
    () =>
      trail
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: { shared: true }, geometry: toLineString(trail.points) }],
          }
        : undefined,
    [trail],
  );
  const bounds = useMemo(() => (trail ? boundsOf(trail.points) : null), [trail]);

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

  const addPhotos = async (source: 'camera' | 'library') => {
    setBusy('photos');
    setError(null);
    try {
      const picked = await pickPhotos(source, MAX_PHOTOS - photos.length);
      if (!picked.length) return;
      setPhotos((current) => [...current, ...picked].slice(0, MAX_PHOTOS));
      const located = picked.find((p) => p.gps);
      if (located?.gps && (!pin || pin.source === 'trail')) {
        setPin({ spot: { lat: located.gps.lat, lon: located.gps.lon, ele: located.gps.ele }, source: 'photo' });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const post = async () => {
    if (!pin) return;
    setBusy('posting');
    setError(null);
    try {
      // Phone GPS altitude is rough; the trail line's elevation at that spot is steadier.
      const near = nearestPoint(trail.points, pin.spot);
      const ele = near && near.distanceM < 100 && near.point.ele != null ? near.point.ele : pin.spot.ele;
      await publishPost(userId, {
        trailId: trail.id,
        kind,
        body,
        spot: { ...pin.spot, ele },
        spotFromDevice: pin.source === 'device',
        photos,
      });
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/t/[id]', params: { id: trail.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const canPost = busy == null && pin != null && (body.trim().length > 0 || photos.length > 0);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: trail.name }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.mapWrap}>
          <TrailMap
            trails={line}
            initialBounds={bounds}
            pin={pin ? [pin.spot.lon, pin.spot.lat] : null}
            onMapPress={([lon, lat]) => setPin({ spot: { lat, lon, ele: null }, source: 'manual' })}
          />
        </View>
        {pin && <Text style={styles.hint}>{PIN_HINT[pin.source]}</Text>}

        <View style={styles.card}>
          <Text style={styles.label}>What is it?</Text>
          <View style={styles.chips}>
            {NOTE_KINDS.map((k) => {
              const on = k.kind === kind;
              return (
                <Pressable
                  key={k.kind}
                  onPress={() => setKind(k.kind)}
                  style={[styles.chip, on && styles.chipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}>
                  <View style={[styles.dot, { backgroundColor: NOTE_COLOR[k.kind] }]} />
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{k.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={photos.length ? 'Add a caption (optional)' : 'e.g. Big fir down across the trail past the creek'}
            placeholderTextColor="#9b968b"
            style={[styles.input, styles.multiline]}
            multiline
            maxLength={4000}
          />

          {photos.length > 0 && (
            <View style={styles.thumbs}>
              {photos.map((p, i) => (
                <View key={p.uri} style={styles.thumbWrap}>
                  <Image source={{ uri: p.uri }} style={styles.thumb} contentFit="cover" />
                  <Pressable
                    onPress={() => setPhotos((current) => current.filter((_, j) => j !== i))}
                    style={styles.remove}
                    accessibilityRole="button"
                    accessibilityLabel="Remove photo"
                    hitSlop={8}>
                    <Text style={styles.removeText}>×</Text>
                  </Pressable>
                  {!p.gps && <Text style={styles.noGps}>no GPS · uses pin</Text>}
                </View>
              ))}
            </View>
          )}

          {photos.length < MAX_PHOTOS && (
            <View style={styles.row}>
              <Pressable
                style={[styles.button, styles.secondary, styles.flex, busy != null && styles.disabled]}
                disabled={busy != null}
                onPress={() => addPhotos('camera')}
                accessibilityRole="button">
                <Text style={styles.secondaryText}>Take photo</Text>
              </Pressable>
              <Pressable
                style={[styles.button, styles.secondary, styles.flex, busy != null && styles.disabled]}
                disabled={busy != null}
                onPress={() => addPhotos('library')}
                accessibilityRole="button">
                {busy === 'photos' ? (
                  <ActivityIndicator color={COLORS.forest} />
                ) : (
                  <Text style={styles.secondaryText}>Choose photos</Text>
                )}
              </Pressable>
            </View>
          )}
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.button, styles.primary, !canPost && styles.disabled]}
          onPress={post}
          disabled={!canPost}
          accessibilityRole="button">
          {busy === 'posting' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Post</Text>}
        </Pressable>
        <Text style={styles.hint}>Members of this trail’s groups will see it in Recent activity.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  mapWrap: { height: 260, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 16, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  label: { fontWeight: '600', color: COLORS.ink },
  hint: { color: COLORS.muted, fontSize: 12, textAlign: 'center' },
  muted: { color: COLORS.muted, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  chipOn: { backgroundColor: '#e3efe0', borderColor: COLORS.moss },
  chipText: { color: COLORS.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: COLORS.forest },
  dot: { width: 10, height: 10, borderRadius: 5 },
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
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumbWrap: { width: 96 },
  thumb: { width: 96, height: 96, borderRadius: 8, backgroundColor: '#eee' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { color: '#fff', fontWeight: '800', fontSize: 16, lineHeight: 18 },
  noGps: { color: COLORS.muted, fontSize: 10, marginTop: 2 },
  row: { flexDirection: 'row', gap: 10 },
  button: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: COLORS.forest },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border },
  secondaryText: { color: COLORS.forest, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  error: { color: COLORS.record },
});
