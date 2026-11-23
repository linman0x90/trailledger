import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';
import { ELEVATION_SOURCE_LABEL } from '@/lib/elevation';
import { errorMessage } from '@/lib/error-message';

type Props = {
  source: 'gps' | 'dem';
  /** Offered when the heights are GPS and the viewer may fix them. */
  onCorrect?: () => Promise<void>;
};

/** Says where a trail's heights came from, with a button to switch GPS heights to terrain data. */
export function ElevationSource({ source, onCorrect }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const correct = async () => {
    if (!onCorrect) return;
    setBusy(true);
    setError(null);
    try {
      await onCorrect();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>{ELEVATION_SOURCE_LABEL[source]}</Text>
      {source === 'gps' && onCorrect && (
        <Pressable
          onPress={correct}
          disabled={busy}
          style={[styles.button, busy && styles.disabled]}
          accessibilityRole="button">
          {busy ? (
            <ActivityIndicator color={COLORS.forest} />
          ) : (
            <Text style={styles.buttonText}>Correct with terrain data</Text>
          )}
        </Pressable>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginTop: 4 },
  text: { color: COLORS.muted, fontSize: 12 },
  button: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#fff',
  },
  buttonText: { color: COLORS.forest, fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.6 },
  error: { color: COLORS.record, fontSize: 13 },
});
