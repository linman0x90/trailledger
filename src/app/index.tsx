import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { TrailMap } from '@/components/trail-map';
import { REGION } from '@/lib/region';

export default function MapScreen() {
  const [hasLocation, setHasLocation] = useState(false);

  useEffect(() => {
    // On web the browser prompts when the user taps the locate button instead.
    if (Platform.OS === 'web') return;
    Location.requestForegroundPermissionsAsync().then(({ granted }) => setHasLocation(granted));
  }, []);

  return (
    <View style={styles.screen}>
      <TrailMap showUserLocation={hasLocation} />
      <View style={styles.banner} pointerEvents="none">
        <Text style={styles.title}>TrailLedger</Text>
        <Text style={styles.subtitle}>{REGION.name}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  banner: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 12 : 56,
    left: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  title: { fontSize: 18, fontWeight: '700', color: '#2f4a2c' },
  subtitle: { fontSize: 12, color: '#555' },
});
