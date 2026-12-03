import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  UserLocation,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { applyMapType, hasMapTypes, loadTrailStyle } from '@/lib/map-style';
import { useMapType } from '@/lib/map-type';
import { useRegion } from '@/lib/region';

import {
  EMPTY_POINTS,
  EMPTY_TRAILS,
  LIVE_TRACK_COLOR,
  glowFilter,
  liveTrackData,
  MARKER_PAINT,
  PIN_PAINT,
  pinData,
  TRAIL_GLOW_PAINT,
  TRAIL_LINE_COLOR,
  trailFromFeature,
  type TrailMapProps,
} from './trail-map-types';
import { MapTypeSwitch } from './map-type-switch';

/** iOS / Android map, rendered with MapLibre Native. */
export function TrailMap({
  showUserLocation = false,
  trails,
  liveTrack,
  initialBounds,
  followUser = false,
  onTrailPress,
  highlightId,
  markers,
  pin,
  onMapPress,
  mapTypeTop = 10,
}: TrailMapProps) {
  const [mapStyle, setMapStyle] = useState<StyleSpecification | string>();
  // Without a trail to frame, open on the county picked in settings (wait for it, or the camera starts elsewhere).
  const region = useRegion();
  const mapType = useMapType();
  // Topo and lidar only exist in the online style (not the saved offline one).
  const typesAvailable = hasMapTypes(mapStyle);
  const shownStyle = useMemo(
    () => (hasMapTypes(mapStyle) ? applyMapType(mapStyle, mapType) : mapStyle),
    [mapStyle, mapType],
  );

  useEffect(() => {
    loadTrailStyle().then(setMapStyle);
  }, []);

  if (!mapStyle || (!initialBounds && !region.ready)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <View style={styles.map}>
      <Map
        style={styles.map}
        mapStyle={shownStyle ?? mapStyle}
        compass
        scaleBar
        logo={false}
        onPress={onMapPress ? (event) => onMapPress(event.nativeEvent.lngLat) : undefined}>
        <Camera
          initialViewState={
            initialBounds
              ? { bounds: initialBounds, padding: { top: 60, bottom: 60, left: 40, right: 40 } }
              : { bounds: region.county.bounds, padding: { top: 10, bottom: 10, left: 10, right: 10 } }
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
            id="saved-trails-glow"
            type="line"
            filter={glowFilter([highlightId]) as never}
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={TRAIL_GLOW_PAINT}
          />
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
            paint={{ 'line-color': TRAIL_LINE_COLOR as never, 'line-width': 3.5 }}
          />
          <Layer
            id="local-trails-line"
            type="line"
            filter={['!=', ['get', 'shared'], true]}
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{ 'line-color': TRAIL_LINE_COLOR as never, 'line-width': 3.5, 'line-dasharray': [2, 1] }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="markers" data={markers ?? EMPTY_POINTS}>
          <Layer id="markers-dot" type="circle" paint={MARKER_PAINT as never} />
        </GeoJSONSource>

        <GeoJSONSource id="pin" data={pinData(pin)}>
          <Layer id="pin-dot" type="circle" paint={PIN_PAINT} />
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
      <MapTypeSwitch available={typesAvailable} style={[styles.switch, { top: mapTypeTop }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  switch: { position: 'absolute', left: 10 },
});
