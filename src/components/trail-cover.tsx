import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { setTrailCover, signPhotoUrls } from '@/lib/community';
import { errorMessage } from '@/lib/error-message';

type Photo = { id: string; storage_path: string };

type Props = {
  trailId: string;
  coverId: string | null;
  coverPath: string | null;
  /** The trail's photos the viewer can see (members only). */
  photos: Photo[];
  /** Its creator or a moderator, online. */
  canEdit: boolean;
  onChanged: () => void | Promise<void>;
};

/** A shared trail's cover photo, and for its creator a way to pick another one of its photos. */
export function TrailCover({ trailId, coverId, coverPath, photos, canEdit, onChanged }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Whoever can change the cover gets every photo signed up front, so the chooser opens filled in.
  const paths = [coverPath, ...(canEdit ? photos.map((p) => p.storage_path) : [])].filter(
    (p): p is string => !!p,
  );
  const urls = useSignedUrls(paths);
  const coverUrl = coverPath ? urls.get(coverPath) : undefined;

  const choose = async (photo: Photo) => {
    if (photo.id === coverId) {
      setChoosing(false);
      return;
    }
    setSaving(photo.id);
    setError(null);
    try {
      await setTrailCover(trailId, photo.id);
      await onChanged();
      setChoosing(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  if (!coverPath && !(canEdit && photos.length)) return null;

  return (
    <View style={styles.wrap}>
      {coverPath && (
        <Image
          source={coverUrl ? { uri: coverUrl, cacheKey: coverPath } : undefined}
          style={styles.cover}
          contentFit="cover"
          transition={150}
          accessibilityLabel="Trail cover photo"
        />
      )}
      {canEdit && photos.length > 0 && !choosing && (
        <Pressable onPress={() => setChoosing(true)} hitSlop={8} accessibilityRole="button" style={styles.changeRow}>
          <Text style={styles.link}>{coverPath ? 'Change cover' : 'Choose a cover photo'}</Text>
        </Pressable>
      )}
      {choosing && (
        <View style={styles.chooser}>
          <Text style={styles.hint}>Tap the photo to show on the map and at the top of this page.</Text>
          <View style={styles.thumbs} accessibilityRole="radiogroup" accessibilityLabel="Cover photo">
            {photos.map((p, i) => {
              const isCover = p.id === coverId;
              const url = urls.get(p.storage_path);
              return (
                <Pressable
                  key={p.id}
                  onPress={() => choose(p)}
                  disabled={saving != null}
                  accessibilityRole="radio"
                  aria-checked={isCover}
                  accessibilityLabel={`Photo ${i + 1}${isCover ? ', cover' : ', make it the cover'}`}>
                  <Image
                    source={url ? { uri: url, cacheKey: p.storage_path } : undefined}
                    style={[styles.thumb, isCover && styles.thumbCover]}
                    contentFit="cover"
                  />
                  {isCover && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>★ Cover</Text>
                    </View>
                  )}
                  {saving === p.id && (
                    <View style={styles.saving}>
                      <ActivityIndicator color="#fff" />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={() => setChoosing(false)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

/** Signed addresses for photo files, fetched once per set of paths. */
function useSignedUrls(paths: string[]) {
  const key = [...new Set(paths)].sort().join('|');
  const [signed, setSigned] = useState<{ key: string; urls: Map<string, string> }>({ key: '', urls: new Map() });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    signPhotoUrls(key.split('|'))
      .then((urls) => {
        if (!cancelled) setSigned({ key, urls });
      })
      // No signal: the photos just don't show.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key]);

  return signed.urls;
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  // Sits flush with the top of its card (padding 16, corner radius 14).
  cover: {
    height: 190,
    marginHorizontal: -16,
    marginTop: -16,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    backgroundColor: '#eee',
  },
  changeRow: { alignSelf: 'flex-start' },
  link: { color: COLORS.forest, fontWeight: '700' },
  chooser: { gap: 8 },
  hint: { color: COLORS.muted, fontSize: 12 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 96, height: 96, borderRadius: 8, backgroundColor: '#eee', borderWidth: 3, borderColor: 'transparent' },
  thumbCover: { borderColor: '#FFC21A' },
  badge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  saving: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { color: COLORS.record, fontSize: 13 },
});
