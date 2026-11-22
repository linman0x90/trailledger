import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useRef } from 'react';

import { DEM_SOURCE_ID, loadTrailStyle } from '@/lib/map-style';
import { REGION } from '@/lib/region';

type Props = {
  /** Unused on web: the browser asks for location when the locate button is pressed. */
  showUserLocation?: boolean;
};

/** Web map, rendered with MapLibre GL JS. Supports 3D terrain via the mountain button. */
export function TrailMap(_props: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let map: import('maplibre-gl').Map | undefined;

    (async () => {
      const [maplibre, style] = await Promise.all([import('maplibre-gl'), loadTrailStyle()]);
      if (disposed || !containerRef.current) return;

      map = new maplibre.Map({
        container: containerRef.current,
        style: style as import('maplibre-gl').StyleSpecification | string,
        center: REGION.center,
        zoom: REGION.initialZoom,
        minZoom: 7,
        maxPitch: 75,
      });

      map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
      map.addControl(
        new maplibre.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
          trackUserLocation: true,
          showAccuracyCircle: true,
        }),
        'top-right',
      );
      if (typeof style !== 'string') {
        map.addControl(
          new maplibre.TerrainControl({ source: DEM_SOURCE_ID, exaggeration: 1.3 }),
          'top-right',
        );
      }
      map.addControl(new maplibre.ScaleControl({ unit: 'imperial' }), 'bottom-left');
    })();

    return () => {
      disposed = true;
      map?.remove();
    };
  }, []);

  return <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />;
}
