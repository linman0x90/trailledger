import type { LngLat, LngLatBounds } from '@maplibre/maplibre-react-native';

/**
 * The area TrailLedger covers to start: Mason County, Washington
 * (Shelton, Hood Canal, Lake Cushman and the southeast Olympics).
 */
export const REGION = {
  name: 'Mason County, WA',
  /** Roughly the middle of the county, a little northwest of Shelton. */
  center: [-123.18, 47.33] as LngLat,
  /** [west, south, east, north], padded slightly beyond the county line. */
  bounds: [-123.6, 47.05, -122.75, 47.65] as LngLatBounds,
  initialZoom: 9.5,
};
