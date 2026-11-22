import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '@/constants/colors';

/** Round profile picture, or initials when there isn't one. */
export function Avatar({ name, url, size = 36 }: { name: string | null; url: string | null; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (url) {
    return <Image source={{ uri: url }} style={[styles.base, box]} contentFit="cover" accessibilityIgnoresInvertColors />;
  }
  const initials = (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
  return (
    <View style={[styles.base, styles.fallback, box]}>
      <Text style={[styles.initials, { fontSize: size * 0.4 }]}>{initials || '?'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: '#e3efe0', overflow: 'hidden' },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initials: { color: COLORS.forest, fontWeight: '700' },
});
