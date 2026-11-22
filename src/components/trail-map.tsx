import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  UserLocation,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { loadTrailStyle } from '@/lib/map-style';
import { REGION } from '@/lib/region';

import {
  EMPTY_TRAILS,
  LIVE_TRACK_COLOR,
  liveTrackData,
  TRAIL_COLOR,
  trailFromFeature,
  type TrailMapProps,
} from './trail-map-types';

/** iOS / Android map, rendered with MapLibre Native. */
export function TrailMap({
  showUserLocation = false,
  trails,
  liveTrack,
  initialBounds,
  followUser = false,
  onTrailPress,
}: TrailMapProps) {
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
        initialViewState={
          initialBounds
            ? { bounds: initialBounds, padding: { top: 60, bottom: 60, left: 40, right: 40 } }
            : { center: REGION.center, zoom: REGION.initialZoom }
        }
        minZoom={7}
        trackUserLocation={followUser && showUserLocation ? 'course' : undefined}
      />

      <GeoJSONSource
        id="saved-trails"
        data={trails ?? EMPTY_TRAILS}
        hitbox={{ top: 12, bottom: 12, left: 12, right: 12 }}
        onPress={
          onTrailPress
            ? (event) => {
                const trail = trailFromFeature(event.nativeEvent.features[0]);
                if (trail) {
                  event.stopPropagation();
                  onTrailPress(trail);
                }
              }
            : undefined
        }>
        <Layer
          id="saved-trails-casing"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.8 }}
        />
        <Layer
          id="shared-trails-line"
          type="line"
          filter={['==', ['get', 'shared'], true]}
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': TRAIL_COLOR, 'line-width': 3.5 }}
        />
        <Layer
          id="local-trails-line"
          type="line"
          filter={['!=', ['get', 'shared'], true]}
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': TRAIL_COLOR, 'line-width': 3.5, 'line-dasharray': [2, 1] }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="live-track" data={liveTrackData(liveTrack)}>
        <Layer
          id="live-track-line"
          type="line"
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': LIVE_TRACK_COLOR, 'line-width': 5 }}
        />
      </GeoJSONSource>

      {showUserLocation && <UserLocation accuracy heading />}
    </Map>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
