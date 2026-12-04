import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { errorMessage } from '@/lib/error-message';
import { pickTrailPhotos, type Spot } from '@/lib/recording/trail-photos';
import type { TrailPhoto } from '@/lib/recording/types';

type Props = {
  photos: TrailPhoto[];
  coverId: string | null;
  onChange: (photos: TrailPhoto[], coverId: string | null) => void;
  /** Where photos without GPS of their own go (the end of the recording). */
  fallback: Spot | null;
  disabled?: boolean;
  /** False to only pick the cover (e.g. a shared trail, whose photos are already uploaded). */
  canAddRemove?: boolean;
};

/** A trail's photos: tap one to make it the cover, × to drop it, or add more. */
export function TrailPhotoPicker({
  photos,
  coverId,
  onChange,
  fallback,
  disabled = false,
  canAddRemove = true,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cover = photos.find((p) => p.id === coverId) ?? photos[0];
  const blocked = disabled || adding;

  const add = async (source: 'camera' | 'library') => {
    setAdding(true);
    setError(null);
    try {
      const added = await pickTrailPhotos(source, fallback);
      if (added.length) onChange([...photos, ...added], cover?.id ?? added[0].id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  const remove = (photo: TrailPhoto) => {
    const rest = photos.filter((p) => p.id !== photo.id);
    onChange(rest, photo.id === cover?.id ? (rest[0]?.id ?? null) : (cover?.id ?? null));
  };

  return (
    <View style={styles.wrap}>
      {photos.length > 0 && (
        <View style={styles.thumbs} accessibilityRole="radiogroup" accessibilityLabel="Cover photo">
          {photos.map((p, i) => {
            const isCover = p.id === cover?.id;
            return (
              <View key={p.id} style={styles.thumbWrap}>
                <Pressable
                  onPress={() => onChange(photos, p.id)}
                  disabled={disabled}
                  accessibilityRole="radio"
                  aria-checked={isCover}
                  accessibilityLabel={`Photo ${i + 1}${isCover ? ', cover' : ', make it the cover'}`}>
                  <Image source={{ uri: p.uri }} style={[styles.thumb, isCover && styles.thumbCover]} contentFit="cover" />
                  {isCover && (
                    <View style={styles.coverBadge}>
                      <Text style={styles.coverText}>★ Cover</Text>
                    </View>
                  )}
                </Pressable>
                {canAddRemove && (
                  <Pressable
                    onPress={() => remove(p)}
                    disabled={disabled}
                    style={styles.remove}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove photo ${i + 1}`}
                    hitSlop={8}>
                    <Text style={styles.removeText}>×</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}
      {photos.length > 1 && <Text style={styles.hint}>Tap a photo to make it the cover shown on the map.</Text>}
      {error && <Text style={styles.error}>{error}</Text>}
      {canAddRemove && (
        <View style={styles.row}>
          <Pressable
            style={[styles.button, blocked && styles.disabled]}
            disabled={blocked}
            onPress={() => add('camera')}
            accessibilityRole="button">
            <Text style={styles.buttonText}>📷 Take photo</Text>
          </Pressable>
          <Pressable
            style={[styles.button, blocked && styles.disabled]}
            disabled={blocked}
            onPress={() => add('library')}
            accessibilityRole="button">
            {adding ? <ActivityIndicator color={COLORS.forest} /> : <Text style={styles.buttonText}>🖼 Choose photos</Text>}
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumbWrap: { width: 96, height: 96 },
  thumb: { width: 96, height: 96, borderRadius: 8, backgroundColor: '#eee', borderWidth: 3, borderColor: 'transparent' },
  thumbCover: { borderColor: '#FFC21A' },
  coverBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coverText: { color: '#fff', fontSize: 11, fontWeight: '700' },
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
  hint: { color: COLORS.muted, fontSize: 12 },
  error: { color: COLORS.record, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  buttonText: { color: COLORS.forest, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
