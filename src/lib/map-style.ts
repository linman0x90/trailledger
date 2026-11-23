import type {
  LayerSpecification,
  RasterDEMSourceSpecification,
  RasterSourceSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-react-native';

import { TERRARIUM_URL } from './dem';
import { kv } from './kv';

/** Free, keyless OpenStreetMap vector basemap (https://openfreemap.org). */
export const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Source id for the elevation tiles, shared by hillshading and 3D terrain. */
export const DEM_SOURCE_ID = 'terrain-dem';

/**
 * Terrarium-encoded elevation tiles from the AWS Open Data "Terrain Tiles"
 * dataset (USGS 3DEP/NED in the US). Free, no API key.
 */
export const DEM_SOURCE: RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: [TERRARIUM_URL],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
  attribution:
    '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> (USGS 3DEP)',
};

const HILLSHADE_LAYER: LayerSpecification = {
  id: 'hillshade',
  type: 'hillshade',
  source: DEM_SOURCE_ID,
  paint: {
    'hillshade-exaggeration': 0.45,
    'hillshade-shadow-color': '#3d3a33',
    'hillshade-highlight-color': '#ffffff',
    'hillshade-accent-color': '#5a5548',
  },
};

// --- Map types: the standard map, USGS topo, and Washington lidar. ---

/** Which background the map shows. The choice is kept per device (see map-type.ts). */
export type MapType = 'standard' | 'topo' | 'lidar';

export const MAP_TYPE_LABEL: Record<MapType, string> = { standard: 'Map', topo: 'Topo', lidar: 'Lidar' };

const TOPO_LAYER_ID = 'usgs-topo';
const LIDAR_LAYER_ID = 'wa-lidar';

/** USGS National Map topo: contours, trails, forest roads, place names. Public domain, no key. */
const TOPO_SOURCE: RasterSourceSpecification = {
  type: 'raster',
  tiles: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'],
  tileSize: 256,
  maxzoom: 16,
  attribution: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>',
};

/**
 * Washington DNR's bare-earth lidar hillshade: the ground with the trees taken
 * away, which shows old roads, trail beds and creek channels. Drawn on request
 * (no cached tiles), 512 px per 256 px tile so it's sharp on phone screens.
 * Transparent where there's no lidar, including outside Washington.
 */
const LIDAR_SOURCE: RasterSourceSpecification = {
  type: 'raster',
  tiles: [
    'https://gis.dnr.wa.gov/site1/rest/services/Public_Geology/Lidar_Hillshade/MapServer/export' +
      '?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png&transparent=true&layers=show:1&f=image',
  ],
  tileSize: 256,
  // Lidar detail means nothing at state scale, and big areas are slow to draw.
  minzoom: 9,
  maxzoom: 18,
  attribution: 'Lidar: <a href="https://lidarportal.dnr.wa.gov/">Washington Geological Survey</a>',
};

/** Which of our layers show for each map type. Standard is the basemap with our own shading. */
const VISIBLE_LAYERS: Record<MapType, Record<string, boolean>> = {
  standard: { hillshade: true, [TOPO_LAYER_ID]: false, [LIDAR_LAYER_ID]: false },
  // The topo map has its own shading; the lidar is shading.
  topo: { hillshade: false, [TOPO_LAYER_ID]: true, [LIDAR_LAYER_ID]: false },
  lidar: { hillshade: false, [TOPO_LAYER_ID]: false, [LIDAR_LAYER_ID]: true },
};

/** Layer id → 'visible' | 'none' for a map type, for map.setLayoutProperty(). */
export function mapTypeVisibility(type: MapType): [string, 'visible' | 'none'][] {
  return Object.entries(VISIBLE_LAYERS[type]).map(([id, on]) => [id, on ? 'visible' : 'none']);
}

/** False for the plain or offline styles, which have no topo or lidar (they need a signal). */
export function hasMapTypes(style: StyleSpecification | string | undefined): style is StyleSpecification {
  return typeof style === 'object' && style.layers.some((l) => l.id === TOPO_LAYER_ID);
}

/** The style with a map type's layers shown and the others hidden (for maps that take a whole style). */
export function applyMapType(style: StyleSpecification, type: MapType): StyleSpecification {
  const visibility = new Map(mapTypeVisibility(type));
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const v = visibility.get(layer.id);
      return v ? ({ ...layer, layout: { ...layer.layout, visibility: v } } as LayerSpecification) : layer;
    }),
  };
}

/** Adds the topo and lidar layers, hidden until picked. Online only: they aren't saved for offline use. */
function withMapTypes(style: StyleSpecification): StyleSpecification {
  const layers = [...style.layers];
  // Lidar goes over land cover but under water, rivers, roads and labels, so lakes stay blue and you can
  // still tell where you are. Topo covers the whole basemap.
  const firstAbove = layers.findIndex(
    (l) =>
      ('source-layer' in l && ['water', 'waterway', 'transportation'].includes(l['source-layer'] as string)) ||
      l.type === 'symbol',
  );
  layers.splice(firstAbove === -1 ? layers.length : firstAbove, 0, {
    id: LIDAR_LAYER_ID,
    type: 'raster',
    source: LIDAR_LAYER_ID,
    layout: { visibility: 'none' },
  });
  layers.push({ id: TOPO_LAYER_ID, type: 'raster', source: TOPO_LAYER_ID, layout: { visibility: 'none' } });
  return {
    ...style,
    sources: { ...style.sources, [TOPO_LAYER_ID]: TOPO_SOURCE, [LIDAR_LAYER_ID]: LIDAR_SOURCE },
    layers,
  };
}

/** Highest zoom saved for offline use; the map stretches these tiles when zoomed in further. */
export const OFFLINE_MAX_ZOOM = 14;
const OFFLINE_STYLE_KEY = 'trailledger.offlineStyle.v1';
/** Latin, Latin Extended and punctuation: enough for US place and road names. */
const GLYPH_RANGES = ['0-255', '256-511', '8192-8447'];

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Loads the basemap style and adds elevation: shaded relief on every platform,
 * plus a terrain entry that MapLibre GL (web) uses for 3D tilt views. Topo and
 * lidar layers come along hidden; see applyMapType() / mapTypeVisibility().
 *
 * With no (or very weak) signal it falls back to the style saved with the
 * last offline map download, then to the plain basemap URL.
 */
export async function loadTrailStyle(): Promise<StyleSpecification | string> {
  try {
    return withMapTypes(withElevation(await fetchJson<StyleSpecification>(BASEMAP_STYLE_URL, 6000)));
  } catch (error) {
    const offline = await kv.get<StyleSpecification>(OFFLINE_STYLE_KEY);
    if (offline) return offline;
    console.warn('Could not load basemap style; showing map without hillshading.', error);
    return BASEMAP_STYLE_URL;
  }
}

export type TileTemplate = { template: string; minzoom: number; maxzoom: number };

/** Everything an offline download needs: a self-contained style and the files it refers to. */
export type OfflineStylePlan = {
  style: StyleSpecification;
  /** Tile URL templates and the zooms each source has. */
  templates: TileTemplate[];
  /** Fonts and sprites. */
  extraUrls: string[];
};

/**
 * Builds a style that works with no network. The basemap's tile addresses
 * include a weekly version, so they are copied in from its TileJSON: an
 * offline map must ask for exactly the tiles that were downloaded.
 */
export async function buildOfflineStyle(): Promise<OfflineStylePlan> {
  const style = withElevation(await fetchJson<StyleSpecification>(BASEMAP_STYLE_URL));
  const sources: StyleSpecification['sources'] = {};
  const templates: TileTemplate[] = [];

  for (const [id, source] of Object.entries(style.sources)) {
    let resolved = source;
    if ((source.type === 'vector' || source.type === 'raster') && 'url' in source && source.url && !source.tiles) {
      const tilejson = await fetchJson<{ tiles: string[]; minzoom?: number; maxzoom?: number; attribution?: string }>(
        source.url,
      );
      const { url: _url, ...rest } = source;
      resolved = {
        ...rest,
        tiles: tilejson.tiles,
        minzoom: tilejson.minzoom ?? 0,
        maxzoom: tilejson.maxzoom ?? OFFLINE_MAX_ZOOM,
        attribution: source.attribution ?? tilejson.attribution,
      } as typeof source;
    }
    if (id === DEM_SOURCE_ID) resolved = { ...DEM_SOURCE, maxzoom: OFFLINE_MAX_ZOOM };
    sources[id] = resolved;

    if ('tiles' in resolved && resolved.tiles?.length) {
      templates.push({
        template: resolved.tiles[0],
        minzoom: resolved.minzoom ?? 0,
        maxzoom: Math.min(resolved.maxzoom ?? OFFLINE_MAX_ZOOM, OFFLINE_MAX_ZOOM),
      });
    }
  }

  const extraUrls: string[] = [];
  if (typeof style.glyphs === 'string') {
    const stacks = new Set<string>();
    for (const layer of style.layers) {
      const font = layer.type === 'symbol' ? layer.layout?.['text-font'] : undefined;
      if (Array.isArray(font) && font.every((f) => typeof f === 'string')) stacks.add(font.join(','));
    }
    for (const stack of stacks) {
      for (const range of GLYPH_RANGES) {
        extraUrls.push(style.glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', range));
      }
    }
  }
  const sprites = typeof style.sprite === 'string' ? [style.sprite] : (style.sprite ?? []).map((s) => s.url);
  for (const base of sprites) {
    for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) extraUrls.push(base + suffix);
  }

  return { style: { ...style, sources }, templates, extraUrls };
}

/** Remembers the style used for the latest offline download, for loadTrailStyle() to fall back on. */
export async function saveOfflineStyle(style: StyleSpecification) {
  await kv.set(OFFLINE_STYLE_KEY, style);
}

function withElevation(style: StyleSpecification): StyleSpecification {
  const layers = [...style.layers];
  // Draw the shading under roads and labels, above land and water fills.
  const firstSymbol = layers.findIndex((layer) => layer.type === 'symbol');
  layers.splice(firstSymbol === -1 ? layers.length : firstSymbol, 0, HILLSHADE_LAYER);

  return {
    ...style,
    sources: { ...style.sources, [DEM_SOURCE_ID]: DEM_SOURCE },
    layers,
  };
}
