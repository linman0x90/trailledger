import { Camera, Map, UserLocation, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { loadTrailStyle } from '@/lib/map-style';
import { REGION } from '@/lib/region';

type Props = {
  /** Show the user's position once location permission has been granted. */
  showUserLocation: boolean;
};

/** iOS / Android map, rendered with MapLibre Native. */
export function TrailMap({ showUserLocation }: Props) {
  const [mapStyle, setMapStyle] = useState<StyleSpecification | string>();

  useEffect(() => {
    loadTrailStyle().then(setMapStyle);
  }, []);

  if (!mapStyle) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Map style={styles.map} mapStyle={mapStyle} compass scaleBar logo={false}>
      <Camera
        initialViewState={{ center: REGION.center, zoom: REGION.initialZoom }}
        minZoom={7}
      />
      {showUserLocation && <UserLocation accuracy heading />}
    </Map>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
