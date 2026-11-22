import type { LngLatBounds } from '@maplibre/maplibre-react-native';

export type TrailMapProps = {
  /** Show the user's position (native: once location permission has been granted). */
  showUserLocation?: boolean;
  /** Saved trails to draw. Each feature may carry a `name` property. */
  trails?: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  /** The trail being recorded right now. */
  liveTrack?: GeoJSON.LineString | null;
  /** Fit the map to these bounds when it first loads instead of the county view. */
  initialBounds?: LngLatBounds | null;
  /** Keep the map centered on the user (while recording). */
  followUser?: boolean;
};

export const TRAIL_COLOR = '#C0392B';
export const LIVE_TRACK_COLOR = '#1E6FD9';

export const EMPTY_TRAILS: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
  type: 'FeatureCollection',
  features: [],
};

/** A line needs two points to draw; until then show nothing. */
export function liveTrackData(line: GeoJSON.LineString | null | undefined): GeoJSON.GeoJSON {
  return line && line.coordinates.length > 1 ? line : EMPTY_TRAILS;
}
