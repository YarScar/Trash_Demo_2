import { STUDY_BBOX } from './phillyArcGis';

const CARTO_SQL_ENDPOINT = 'https://phl.carto.com/api/v2/sql';

/**
 * Row shape returned by the OPA Properties Public query via CARTO SQL.
 */
export interface OpaPropertyRow {
  cartodb_id: number;
  location: string | null;
  year_built: number;
  market_value: number | null;
  category_code_description: string | null;
  lon: number | null;
  lat: number | null;
}

/**
 * Row shape returned by the L&I Permits query via CARTO SQL.
 */
export interface LiPermitRow {
  cartodb_id: number;
  permitnumber: string | null;
  address: string | null;
  permittype: string | null;
  typeofwork: string | null;
  approvedscopeofwork: string | null;
  issue_year: number;
  lon: number | null;
  lat: number | null;
}

interface CartoSqlResponse<TRow> {
  rows: TRow[];
  error?: string[];
}

/**
 * Executes a read-only SQL query against the City of Philadelphia's CARTO SQL API.
 * Uses GET with URL-encoded `q` parameter (CORS-enabled, no API key required).
 */
async function queryCartoSql<TRow>(sql: string): Promise<TRow[]> {
  const params = new URLSearchParams({ q: sql });
  const response = await fetch(`${CARTO_SQL_ENDPOINT}?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`CARTO SQL API error: HTTP ${response.status}`);
  }

  const data = (await response.json()) as CartoSqlResponse<TRow>;
  if (Array.isArray(data.error) && data.error.length > 0) {
    throw new Error(`CARTO SQL query failed: ${data.error.join('; ')}`);
  }

  return Array.isArray(data.rows) ? data.rows : [];
}

/**
 * Fetches up to 15,000 Office of Property Assessment (OPA) parcels with valid `year_built`
 * inside the Kensington & surrounding neighborhoods bounding box.
 */
export async function fetchBuildingAge(): Promise<OpaPropertyRow[]> {
  const sql = `
    SELECT cartodb_id, location, year_built, market_value, category_code_description,
           ST_X(the_geom) AS lon, ST_Y(the_geom) AS lat
    FROM opa_properties_public
    WHERE the_geom && ST_MakeEnvelope(${STUDY_BBOX.west}, ${STUDY_BBOX.south}, ${STUDY_BBOX.east}, ${STUDY_BBOX.north}, 4326)
      AND year_built IS NOT NULL
      AND year_built > 1750
      AND year_built <= 2026
    LIMIT 15000
  `.trim();

  return queryCartoSql<OpaPropertyRow>(sql);
}

/**
 * Fetches up to 8,000 major L&I construction, demolition, and zoning permits issued
 * since 2017 within the study bounding box.
 */
export async function fetchPermits(): Promise<LiPermitRow[]> {
  const sql = `
    SELECT cartodb_id, permitnumber, address, permittype, typeofwork, approvedscopeofwork,
           EXTRACT(YEAR FROM permitissuedate) AS issue_year,
           ST_X(the_geom) AS lon, ST_Y(the_geom) AS lat
    FROM permits
    WHERE the_geom && ST_MakeEnvelope(${STUDY_BBOX.west}, ${STUDY_BBOX.south}, ${STUDY_BBOX.east}, ${STUDY_BBOX.north}, 4326)
      AND permitissuedate >= '2017-01-01'
      AND permittype IN ('RESIDENTIAL BUILDING PERMIT', 'COMMERCIAL BUILDING PERMIT', 'DEMOLITION PERMIT', 'ZONING PERMIT')
    LIMIT 8000
  `.trim();

  return queryCartoSql<LiPermitRow>(sql);
}
