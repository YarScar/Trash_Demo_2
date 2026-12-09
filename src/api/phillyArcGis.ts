import type { AnnualScoreMap } from '../store/useMapStore';

/**
 * Spatial bounding box covering Kensington and its six comparison neighborhoods:
 * Fishtown, Olde Kensington, Norris Square, Harrowgate, Port Richmond, and Fairhill.
 */
export const STUDY_BBOX = {
  west: -75.155,
  south: 39.965,
  east: -75.09,
  north: 40.015,
} as const;

const LITTER_BLOCKS_ENDPOINT =
  'https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Litter_Index_Blocks/FeatureServer/0/query';

const NEIGHBORHOODS_ENDPOINT =
  'https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Litter_Index_Neighborhoods/FeatureServer/0/query';

export interface GeoJsonLineGeometry {
  type: 'LineString' | 'MultiLineString';
  coordinates: number[][] | number[][][];
}

export interface GeoJsonPolygonGeometry {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][] | number[][][][];
}

export interface LitterBlockFeatureProperties {
  OBJECTID: number;
  HUNDRED_BLOCK: string | null;
  NEIGHBORHOOD: string | null;
  SCORE_2017?: number | null;
  SCORE_2018?: number | null;
  SCORE_2019?: number | null;
  SCORE_2020?: number | null;
  SCORE_2021?: number | null;
  SCORE_2022?: number | null;
  SCORE_2023?: number | null;
  SCORE_2024?: number | null;
  SCORE_2025?: number | null;
  [key: string]: unknown;
}

export interface LitterBlockFeature {
  type: 'Feature';
  geometry: GeoJsonLineGeometry | null;
  properties: LitterBlockFeatureProperties;
}

export interface NeighborhoodFeatureProperties {
  NEIGHBORHOOD?: string;
  MAPNAME?: string;
  NAME?: string;
  SCORE_2017?: number | null;
  SCORE_2018?: number | null;
  SCORE_2019?: number | null;
  SCORE_2020?: number | null;
  SCORE_2021?: number | null;
  SCORE_2022?: number | null;
  SCORE_2023?: number | null;
  SCORE_2024?: number | null;
  SCORE_2025?: number | null;
  [key: string]: unknown;
}

export interface NeighborhoodFeature {
  type: 'Feature';
  geometry: GeoJsonPolygonGeometry | null;
  properties: NeighborhoodFeatureProperties;
}

interface ArcGisGeoJsonResponse<TFeature> {
  type: 'FeatureCollection';
  features: TFeature[];
  exceededTransferLimit?: boolean;
  properties?: {
    exceededTransferLimit?: boolean;
  };
  error?: {
    code?: number;
    message?: string;
  };
}

/**
 * Helper to extract a normalized 2017-2025 AnnualScoreMap from ArcGIS feature properties.
 * Missing, NaN, or null fields are stored explicitly as `null` so the UI can render
 * dashed gray lines and gaps in the SVG sparkline.
 */
export function extractAnnualScores(
  props: Record<string, unknown>
): AnnualScoreMap {
  const scores: AnnualScoreMap = {};
  for (let year = 2017; year <= 2025; year++) {
    const raw = props[`SCORE_${year}`];
    scores[year] = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  }
  return scores;
}

/**
 * Fetches all block-level Philadelphia Litter Index segments within the study bounding box.
 *
 * ArcGIS REST FeatureServer caps single responses at 2,000 features (`exceededTransferLimit: true`).
 * Since the Kensington + surrounding neighborhoods bbox contains ~2,400 street segments,
 * this function automatically paginates using `resultOffset` until all features are retrieved.
 */
export async function fetchLitterBlocks(): Promise<LitterBlockFeature[]> {
  const allFeatures: LitterBlockFeature[] = [];
  let resultOffset = 0;
  let hasMore = true;

  const geometryParam = `${STUDY_BBOX.west},${STUDY_BBOX.south},${STUDY_BBOX.east},${STUDY_BBOX.north}`;
  const outFields = [
    'OBJECTID',
    'HUNDRED_BLOCK',
    'NEIGHBORHOOD',
    'SCORE_2017',
    'SCORE_2018',
    'SCORE_2019',
    'SCORE_2020',
    'SCORE_2021',
    'SCORE_2022',
    'SCORE_2023',
    'SCORE_2024',
    'SCORE_2025',
  ].join(',');

  while (hasMore) {
    const params = new URLSearchParams({
      where: '1=1',
      geometry: geometryParam,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      outSR: '4326',
      outFields,
      returnGeometry: 'true',
      f: 'geojson',
      resultOffset: String(resultOffset),
    });

    const response = await fetch(`${LITTER_BLOCKS_ENDPOINT}?${params.toString()}`);
    if (!response.ok) {
      throw new Error(`ArcGIS Litter Blocks API error: HTTP ${response.status}`);
    }

    const data = (await response.json()) as ArcGisGeoJsonResponse<LitterBlockFeature>;
    if (data.error) {
      throw new Error(
        `ArcGIS Litter Blocks query failed: ${data.error.message ?? 'Unknown error'}`
      );
    }

    const pageFeatures = Array.isArray(data.features) ? data.features : [];
    allFeatures.push(...pageFeatures);

    // ArcGIS GeoJSON may place exceededTransferLimit either on root or inside `properties`.
    const exceeded = Boolean(
      data.exceededTransferLimit || data.properties?.exceededTransferLimit
    );

    if (exceeded && pageFeatures.length > 0) {
      resultOffset += pageFeatures.length;
    } else {
      hasMore = false;
    }
  }

  return allFeatures;
}

/**
 * Fetches neighborhood-level Litter Index polygons and annual averages for Kensington
 * and its six comparison neighborhoods.
 */
export async function fetchNeighborhoods(): Promise<NeighborhoodFeature[]> {
  const params = new URLSearchParams({
    where:
      "NEIGHBORHOOD IN ('KENSINGTON','FISHTOWN','OLDE KENSINGTON','NORRIS SQUARE','HARROWGATE','PORT RICHMOND','FAIRHILL')",
    outSR: '4326',
    outFields: '*',
    returnGeometry: 'true',
    f: 'geojson',
  });

  const response = await fetch(`${NEIGHBORHOODS_ENDPOINT}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`ArcGIS Neighborhoods API error: HTTP ${response.status}`);
  }

  const data = (await response.json()) as ArcGisGeoJsonResponse<NeighborhoodFeature>;
  if (data.error) {
    throw new Error(
      `ArcGIS Neighborhoods query failed: ${data.error.message ?? 'Unknown error'}`
    );
  }

  return Array.isArray(data.features) ? data.features : [];
}
