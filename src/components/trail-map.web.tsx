import 'maplibre-gl/dist/maplibre-gl.css';

import type { GeoJSONSource, GeolocateControl, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';

import { DEM_SOURCE_ID, loadTrailStyle } from '@/lib/map-style';
import { REGION } from '@/lib/region';

import {
  EMPTY_TRAILS,
  LIVE_TRACK_COLOR,
  liveTrackData,
  TRAIL_COLOR,
  type TrailMapProps,
} from './trail-map-types';

/** Web map, rendered with MapLibre GL JS. Supports 3D terrain via the mountain button. */
export function TrailMap({ trails, liveTrack, initialBounds, followUser = false }: TrailMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const geolocateRef = useRef<GeolocateControl | null>(null);
  // Only the first value matters: the map is created once.
  const initialBoundsRef = useRef(initialBounds);

  useEffect(() => {
    let disposed = false;
    let created: MapLibreMap | undefined;

    (async () => {
      const [maplibre, style] = await Promise.all([import('maplibre-gl'), loadTrailStyle()]);
      if (disposed || !containerRef.current) return;

      const bounds = initialBoundsRef.current;
      created = new maplibre.Map({
        container: containerRef.current,
        style: style as import('maplibre-gl').StyleSpecification | string,
        ...(bounds
          ? { bounds, fitBoundsOptions: { padding: 50 } }
          : { center: REGION.center, zoom: REGION.initialZoom }),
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
          id: 'saved-trails-casing',
          type: 'line',
          source: 'saved-trails',
          layout: lineLayout,
          paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.8 },
        });
        m.addLayer({
          id: 'saved-trails-line',
          type: 'line',
          source: 'saved-trails',
          layout: lineLayout,
          paint: { 'line-color': TRAIL_COLOR, 'line-width': 3.5, 'line-dasharray': [2, 1] },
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
    (map?.getSource('live-track') as GeoJSONSource | undefined)?.setData(liveTrackData(liveTrack));
  }, [map, liveTrack]);

  // While recording, turn on the blue-dot follow mode.
  useEffect(() => {
    if (map && followUser) geolocateRef.current?.trigger();
  }, [map, followUser]);

  return <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />;
}
