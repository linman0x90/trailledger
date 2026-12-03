import 'maplibre-gl/dist/maplibre-gl.css';

import type { GeoJSONSource, GeolocateControl, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';

import { DEM_SOURCE_ID, hasMapTypes, loadTrailStyle, mapTypeVisibility } from '@/lib/map-style';
import { useMapType } from '@/lib/map-type';

import { MapTypeSwitch } from './map-type-switch';
import { getRegion } from '@/lib/region';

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

/** Web map, rendered with MapLibre GL JS. Supports 3D terrain via the mountain button. */
export function TrailMap({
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
  const containerRef = useRef<HTMLDivElement>(null);
  const mapType = useMapType();
  // Topo and lidar only exist in the online style (not the saved offline one).
  const [typesAvailable, setTypesAvailable] = useState(false);
  // Map click handlers are registered once; they read the latest callbacks from here.
  const onTrailPressRef = useRef(onTrailPress);
  const onMapPressRef = useRef(onMapPress);
  useEffect(() => {
    onTrailPressRef.current = onTrailPress;
    onMapPressRef.current = onMapPress;
  }, [onTrailPress, onMapPress]);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  // The trail under the mouse pointer, which glows like the selected one.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const geolocateRef = useRef<GeolocateControl | null>(null);
  // Only the first value matters: the map is created once.
  const initialBoundsRef = useRef(initialBounds);

  useEffect(() => {
    let disposed = false;
    let created: MapLibreMap | undefined;

    (async () => {
      const [maplibre, style, region] = await Promise.all([import('maplibre-gl'), loadTrailStyle(), getRegion()]);
      if (disposed || !containerRef.current) return;
      setTypesAvailable(hasMapTypes(style));

      // The bundle hides the worker file MapLibre looks for next to itself;
      // scripts/copy-maplibre-worker.mjs puts a matching copy in public/.
      maplibre.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${maplibre.getVersion()}`);

      const bounds = initialBoundsRef.current;
      created = new maplibre.Map({
        container: containerRef.current,
        style: style as import('maplibre-gl').StyleSpecification | string,
        // Frame the trail if there is one, otherwise the county picked in settings.
        bounds: bounds ?? region.bounds,
        fitBoundsOptions: { padding: bounds ? 50 : 10 },
        minZoom: 7,
        maxPitch: 75,
      });

      created.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
      const geolocate = new maplibre.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
        showAccuracyCircle: true,
      });
      geolocateRef.current = geolocate;
      created.addControl(geolocate, 'top-right');
      if (typeof style !== 'string') {
        created.addControl(
          new maplibre.TerrainControl({ source: DEM_SOURCE_ID, exaggeration: 1.3 }),
          'top-right',
        );
      }
      created.addControl(new maplibre.ScaleControl({ unit: 'imperial' }), 'bottom-left');

      created.on('load', () => {
        const m = created!;
        const lineLayout = { 'line-join': 'round', 'line-cap': 'round' } as const;
        m.addSource('saved-trails', { type: 'geojson', data: EMPTY_TRAILS });
        m.addLayer({
          id: 'saved-trails-glow',
          type: 'line',
          source: 'saved-trails',
          filter: glowFilter([]) as never,
          layout: lineLayout,
          paint: TRAIL_GLOW_PAINT,
        });
        m.addLayer({
          id: 'saved-trails-casing',
          type: 'line',
          source: 'saved-trails',
          layout: lineLayout,
          paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.8 },
        });
        m.addLayer({
          id: 'shared-trails-line',
          type: 'line',
          source: 'saved-trails',
          filter: ['==', ['get', 'shared'], true],
          layout: lineLayout,
          paint: { 'line-color': TRAIL_LINE_COLOR as never, 'line-width': 3.5 },
        });
        m.addLayer({
          id: 'local-trails-line',
          type: 'line',
          source: 'saved-trails',
          filter: ['!=', ['get', 'shared'], true],
          layout: lineLayout,
          paint: { 'line-color': TRAIL_LINE_COLOR as never, 'line-width': 3.5, 'line-dasharray': [2, 1] },
        });
        // The wide casing layer doubles as an easy-to-hit tap target.
        m.on('click', 'saved-trails-casing', (e) => {
          const trail = trailFromFeature(e.features?.[0]);
          if (trail) onTrailPressRef.current?.(trail);
        });
        m.on('mousemove', 'saved-trails-casing', (e) => {
          if (!onTrailPressRef.current) return;
          m.getCanvas().style.cursor = 'pointer';
          setHoveredId(trailFromFeature(e.features?.[0])?.id ?? null);
        });
        m.on('mouseleave', 'saved-trails-casing', () => {
          m.getCanvas().style.cursor = '';
          setHoveredId(null);
        });
        m.addSource('markers', { type: 'geojson', data: EMPTY_POINTS });
        m.addLayer({ id: 'markers-dot', type: 'circle', source: 'markers', paint: MARKER_PAINT as never });
        m.addSource('pin', { type: 'geojson', data: EMPTY_POINTS });
        m.addLayer({ id: 'pin-dot', type: 'circle', source: 'pin', paint: PIN_PAINT });
        m.on('click', (e) => {
          // A tap on a trail line goes to the trail handler instead.
          if (onTrailPressRef.current && m.queryRenderedFeatures(e.point, { layers: ['saved-trails-casing'] }).length) {
            return;
          }
          onMapPressRef.current?.([e.lngLat.lng, e.lngLat.lat]);
        });
        m.addSource('live-track', { type: 'geojson', data: EMPTY_TRAILS });
        m.addLayer({
          id: 'live-track-line',
          type: 'line',
          source: 'live-track',
          layout: lineLayout,
          paint: { 'line-color': LIVE_TRACK_COLOR, 'line-width': 5 },
        });
        if (!disposed) setMap(m);
      });
    })();

    return () => {
      disposed = true;
      created?.remove();
    };
  }, []);

  useEffect(() => {
    (map?.getSource('saved-trails') as GeoJSONSource | undefined)?.setData(trails ?? EMPTY_TRAILS);
  }, [map, trails]);

  useEffect(() => {
    map?.setFilter('saved-trails-glow', glowFilter([hoveredId, highlightId]) as never);
  }, [map, hoveredId, highlightId]);

  useEffect(() => {
    (map?.getSource('live-track') as GeoJSONSource | undefined)?.setData(liveTrackData(liveTrack));
  }, [map, liveTrack]);

  useEffect(() => {
    (map?.getSource('markers') as GeoJSONSource | undefined)?.setData(markers ?? EMPTY_POINTS);
  }, [map, markers]);

  useEffect(() => {
    (map?.getSource('pin') as GeoJSONSource | undefined)?.setData(pinData(pin));
  }, [map, pin]);

  useEffect(() => {
    if (!map || !typesAvailable) return;
    for (const [id, visibility] of mapTypeVisibility(mapType)) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
    }
  }, [map, mapType, typesAvailable]);

  // While recording, turn on the blue-dot follow mode.
  useEffect(() => {
    if (map && followUser) geolocateRef.current?.trigger();
  }, [map, followUser]);

  return (
    <>
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      {map && <MapTypeSwitch available={typesAvailable} style={{ position: 'absolute', top: mapTypeTop, left: 10 }} />}
    </>
  );
}
