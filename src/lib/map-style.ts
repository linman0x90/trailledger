import type {
  LayerSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-react-native';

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
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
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

/**
 * Loads the basemap style and adds elevation: shaded relief on every platform,
 * plus a terrain entry that MapLibre GL (web) uses for 3D tilt views.
 *
 * Falls back to the plain basemap URL if the style can't be fetched.
 */
export async function loadTrailStyle(): Promise<StyleSpecification | string> {
  try {
    const response = await fetch(BASEMAP_STYLE_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const style = (await response.json()) as StyleSpecification;
    return withElevation(style);
  } catch (error) {
    console.warn('Could not load basemap style; showing map without hillshading.', error);
    return BASEMAP_STYLE_URL;
  }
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
