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
  /** A trail to draw with a glow, e.g. the one whose card is open. */
  highlightId?: string | null;
  /** Notes and photos, drawn as colored dots. */
  markers?: GeoJSON.FeatureCollection<GeoJSON.Point, MarkerProps>;
  /** A single highlighted spot, e.g. where a new note will go. [lon, lat]. */
  pin?: [number, number] | null;
  /** Called with [lon, lat] when the map (not a trail) is tapped. */
  onMapPress?: (lngLat: [number, number]) => void;
  /** The trail being recorded right now. */
  liveTrack?: GeoJSON.LineString | null;
  /** Fit the map to these bounds when it first loads instead of the county view. */
  initialBounds?: LngLatBounds | null;
  /** Keep the map centered on the user (while recording). */
  followUser?: boolean;
  /** How far from the top the Map / Topo / Lidar switch sits (to clear overlays like the home banner). */
  mapTypeTop?: number;
};

export type TrailFeatureProps = {
  id: string;
  name?: string;
  shared?: boolean;
  status?: 'open' | 'caution' | 'closed';
  difficulty?: 'easy' | 'moderate' | 'hard' | null;
  distanceM?: number;
  gainM?: number;
  /** Shared trails: the cover photo's file in storage. */
  coverPath?: string | null;
  /** Device trails: the cover photo on this device. */
  coverUri?: string | null;
};

export type MarkerProps = { kind: 'note' | 'photo'; note_kind: string | null; resolved: boolean };

/** Reads the trail a tapped map feature belongs to. */
export function trailFromFeature(feature: GeoJSON.Feature | undefined): TrailFeatureProps | null {
  const props = feature?.properties;
  if (!props || typeof props.id !== 'string') return null;
  const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));
  return {
    id: props.id,
    name: props.name,
    // Web map features may stringify booleans.
    shared: props.shared === true || props.shared === 'true',
    status: ['open', 'caution', 'closed'].includes(props.status) ? props.status : undefined,
    difficulty: ['easy', 'moderate', 'hard'].includes(props.difficulty) ? props.difficulty : null,
    distanceM: num(props.distanceM),
    gainM: num(props.gainM),
    coverPath: typeof props.coverPath === 'string' && props.coverPath ? props.coverPath : null,
    coverUri: typeof props.coverUri === 'string' && props.coverUri ? props.coverUri : null,
  };
}

/** Finds a trail by id in the map's collection. */
export function findTrail(
  trails: GeoJSON.FeatureCollection<GeoJSON.LineString> | undefined,
  id: string | null | undefined,
): TrailFeatureProps | null {
  if (!id || !trails) return null;
  return trailFromFeature(trails.features.find((f) => f.properties?.id === id));
}

/** A soft yellow halo drawn under a hovered or selected trail. */
export const TRAIL_GLOW_PAINT = {
  'line-color': '#FFC21A',
  'line-width': 20,
  'line-blur': 4,
  'line-opacity': 0.95,
};

/** Map filter for the glow layer: only the given trails (none when empty). */
export function glowFilter(ids: (string | null | undefined)[]) {
  return ['in', ['get', 'id'], ['literal', ids.filter((id): id is string => !!id)]];
}

export const TRAIL_COLOR = '#C0392B';
export const CAUTION_COLOR = '#E08A1E';
export const CLOSED_COLOR = '#7D786E';

/** Line color by the trail's `status` property: closed grey, caution orange, otherwise red. */
export const TRAIL_LINE_COLOR = [
  'match',
  ['get', 'status'],
  'closed',
  CLOSED_COLOR,
  'caution',
  CAUTION_COLOR,
  TRAIL_COLOR,
];
export const LIVE_TRACK_COLOR = '#1E6FD9';

/** Dot colors by note type; also used for the dots in note lists. */
export const NOTE_COLOR: Record<string, string> = {
  hazard: '#C0392B',
  blowdown: '#C0392B',
  washout: '#C0392B',
  wildlife: '#8E5B2A',
  water: '#2C7FB8',
  viewpoint: '#7B4FA0',
  general: '#4F7A43',
};
export const PHOTO_COLOR = '#E08A1E';
export const RESOLVED_COLOR = '#9B968B';

/** Marker dot style, shared by the web and native maps. */
export const MARKER_PAINT = {
  'circle-radius': 7,
  'circle-color': [
    'case',
    ['==', ['get', 'resolved'], true],
    RESOLVED_COLOR,
    ['==', ['get', 'kind'], 'photo'],
    PHOTO_COLOR,
    ['match', ['get', 'note_kind'], ...Object.entries(NOTE_COLOR).flat(), NOTE_COLOR.general],
  ],
  'circle-stroke-color': '#ffffff',
  'circle-stroke-width': 2,
};

export const PIN_PAINT = {
  'circle-radius': 10,
  'circle-color': LIVE_TRACK_COLOR,
  'circle-stroke-color': '#ffffff',
  'circle-stroke-width': 3,
};

export const EMPTY_TRAILS: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
  type: 'FeatureCollection',
  features: [],
};

export const EMPTY_POINTS: GeoJSON.FeatureCollection<GeoJSON.Point> = { type: 'FeatureCollection', features: [] };

/** A line needs two points to draw; until then show nothing. */
export function liveTrackData(line: GeoJSON.LineString | null | undefined): GeoJSON.GeoJSON {
  return line && line.coordinates.length > 1 ? line : EMPTY_TRAILS;
}

export function pinData(pin: [number, number] | null | undefined): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return pin
    ? {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: pin } }],
      }
    : EMPTY_POINTS;
}
