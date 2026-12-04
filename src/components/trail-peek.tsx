import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { signPhotoUrls, TRAIL_STATUS_LABEL } from '@/lib/community';
import { formatDistance, formatElevation } from '@/lib/geo';

import { DIFFICULTY_LABEL } from './difficulty-picker';
import { CAUTION_COLOR, CLOSED_COLOR, type TrailFeatureProps } from './trail-map-types';

/** The quick look at a trail tapped on the map, with a button to open it in full. */
export function TrailPeek({
  trail,
  onOpen,
  onClose,
}: {
  trail: TrailFeatureProps;
  onOpen: () => void;
  onClose: () => void;
}) {
  const facts = [
    trail.distanceM != null ? formatDistance(trail.distanceM) : null,
    trail.gainM != null ? `${formatElevation(trail.gainM)} climb` : null,
    trail.difficulty ? DIFFICULTY_LABEL[trail.difficulty] : null,
  ].filter(Boolean);
  const warning = trail.status && trail.status !== 'open' ? trail.status : null;
  const cover = useCoverUrl(trail);

  return (
    <View style={styles.card} accessibilityRole="summary" accessibilityLabel={`Trail: ${trail.name ?? 'Untitled'}`}>
      {cover && (
        <Image
          source={{ uri: cover.uri, cacheKey: cover.cacheKey }}
          style={styles.cover}
          contentFit="cover"
          transition={150}
          accessibilityLabel="Trail photo"
        />
      )}
      <View style={styles.header}>
        <Text style={styles.name} numberOfLines={2}>
          {trail.name || 'Untitled trail'}
        </Text>
        <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      {warning && (
        <View style={[styles.status, { backgroundColor: warning === 'closed' ? CLOSED_COLOR : CAUTION_COLOR }]}>
          <Text style={styles.statusText}>{TRAIL_STATUS_LABEL[warning]}</Text>
        </View>
      )}
      {facts.length > 0 && <Text style={styles.facts}>{facts.join('  ·  ')}</Text>}
      <Text style={styles.muted}>{trail.shared ? 'Shared trail' : 'On this device only'}</Text>
      <Pressable onPress={onOpen} style={styles.open} accessibilityRole="button" accessibilityLabel={`Open ${trail.name ?? 'trail'}`}>
        <Text style={styles.openText}>Open</Text>
      </Pressable>
    </View>
  );
}

/** The trail's cover photo: on this device, or a signed address for a shared trail's. */
function useCoverUrl(trail: TrailFeatureProps) {
  const [signed, setSigned] = useState<{ path: string; url: string } | null>(null);
  const path = trail.coverUri ? null : trail.coverPath;

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    signPhotoUrls([path])
      .then((urls) => {
        const url = urls.get(path);
        if (url && !cancelled) setSigned({ path, url });
      })
      // No signal: the card just shows without its photo.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (trail.coverUri) return { uri: trail.coverUri, cacheKey: undefined };
  if (path && signed?.path === path) return { uri: signed.url, cacheKey: path };
  return null;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    overflow: 'hidden',
  },
  cover: { height: 150, marginHorizontal: -14, marginTop: -14, marginBottom: 4, backgroundColor: '#eee' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { flex: 1, fontSize: 18, fontWeight: '700', color: COLORS.ink },
  close: { paddingHorizontal: 4 },
  closeText: { fontSize: 18, color: COLORS.muted },
  status: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  facts: { color: COLORS.ink, fontSize: 15, fontVariant: ['tabular-nums'] },
  muted: { color: COLORS.muted, fontSize: 13 },
  open: { marginTop: 4, backgroundColor: COLORS.forest, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  openText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
