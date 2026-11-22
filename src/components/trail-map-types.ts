import type { LngLatBounds } from '@maplibre/maplibre-react-native';

export type TrailMapProps = {
  /** Show the user's position (native: once location permission has been granted). */
  showUserLocation?: boolean;
  /**
   * Trails to draw. Features carry `id`, `name` and `shared` properties:
   * shared (community) trails are solid lines, device-only trails are dashed.
   */
  trails?: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  /** Called when a trail line is tapped. */
  onTrailPress?: (trail: TrailFeatureProps) => void;
  /** The trail being recorded right now. */
  liveTrack?: GeoJSON.LineString | null;
  /** Fit the map to these bounds when it first loads instead of the county view. */
  initialBounds?: LngLatBounds | null;
  /** Keep the map centered on the user (while recording). */
  followUser?: boolean;
};

export type TrailFeatureProps = { id: string; name?: string; shared?: boolean };

/** Reads the trail a tapped map feature belongs to. */
export function trailFromFeature(feature: GeoJSON.Feature | undefined): TrailFeatureProps | null {
  const props = feature?.properties;
  if (!props || typeof props.id !== 'string') return null;
  // Web map features stringify booleans.
  return { id: props.id, name: props.name, shared: props.shared === true || props.shared === 'true' };
}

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
