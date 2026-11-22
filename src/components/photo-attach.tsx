import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { pickPhotos, type PickedPhoto } from '@/lib/pick-photos';
import { errorMessage } from '@/lib/error-message';

type Props = {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  /** Called with just the newly added photos (e.g. to move a pin to where they were taken). */
  onPicked?: (picked: PickedPhoto[]) => void;
  onError: (message: string | null) => void;
  /** Lets the parent hold off submitting while photos are still being prepared. */
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  max?: number;
  /** Shown under photos that carry no location of their own. */
  noGpsLabel?: string;
};

/** Thumbnails plus "Take photo" / "Choose photos" buttons. */
export function PhotoAttach({
  photos,
  onChange,
  onPicked,
  onError,
  onBusyChange,
  disabled = false,
  max = 4,
  noGpsLabel = 'no GPS',
}: Props) {
  const [picking, setPicking] = useState(false);
  const blocked = disabled || picking;

  const add = async (source: 'camera' | 'library') => {
    setPicking(true);
    onBusyChange?.(true);
    onError(null);
    try {
      const picked = await pickPhotos(source, max - photos.length);
      if (!picked.length) return;
      onChange([...photos, ...picked].slice(0, max));
      onPicked?.(picked);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setPicking(false);
      onBusyChange?.(false);
    }
  };

  return (
    <>
      {photos.length > 0 && (
        <View style={styles.thumbs}>
          {photos.map((p, i) => (
            <View key={p.uri} style={styles.thumbWrap}>
              <Image source={{ uri: p.uri }} style={styles.thumb} contentFit="cover" />
              <Pressable
                onPress={() => onChange(photos.filter((_, j) => j !== i))}
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                hitSlop={8}>
                <Text style={styles.removeText}>×</Text>
              </Pressable>
              {!p.gps && <Text style={styles.noGps}>{noGpsLabel}</Text>}
            </View>
          ))}
        </View>
      )}

      {photos.length < max && (
        <View style={styles.row}>
          <Pressable
            style={[styles.button, blocked && styles.disabled]}
            disabled={blocked}
            onPress={() => add('camera')}
            accessibilityRole="button">
            <Text style={styles.buttonText}>Take photo</Text>
          </Pressable>
          <Pressable
            style={[styles.button, blocked && styles.disabled]}
            disabled={blocked}
            onPress={() => add('library')}
            accessibilityRole="button">
            {picking ? <ActivityIndicator color={COLORS.forest} /> : <Text style={styles.buttonText}>Choose photos</Text>}
          </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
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
