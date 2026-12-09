import { useMemo } from 'react';
import {
  TIMELINE_YEARS,
  useMapStore,
  type AnnualScoreMap,
} from '../../store/useMapStore';
import {
  extractAnnualScores,
  type NeighborhoodFeature,
} from '../../api/phillyArcGis';
import type { LiPermitRow, OpaPropertyRow } from '../../api/phillyCarto';
import { litterScoreToCssColor } from '../../layers/colorUtils';
import { getBuildingEraLabel } from '../../layers/useBuildingAgeLayer';

interface InspectorDrawerProps {
  neighborhoodsData?: NeighborhoodFeature[];
  buildingsData?: OpaPropertyRow[];
  permitsData?: LiPermitRow[];
}

/**
 * Ray-casting point-in-ring test (lon/lat) used to aggregate post-2017 builds
 * and L&I permits per neighborhood for the Kensington baseline comparison table.
 */
function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInNeighborhood(
  lon: number,
  lat: number,
  feature: NeighborhoodFeature
): boolean {
  const geom = feature.geometry;
  if (!geom) return false;
  const polygons =
    geom.type === 'Polygon'
      ? [geom.coordinates as number[][][]]
      : (geom.coordinates as number[][][][]);

  for (const poly of polygons) {
    if (poly.length > 0 && pointInRing(lon, lat, poly[0])) {
      return true;
    }
  }
  return false;
}

/**
 * Inline SVG Sparkline plotting Litter Index scores (1.0 - 4.0) across 2017-2025.
 */
function LitterSparkline({
  scores,
  selectedYear,
}: {
  scores: AnnualScoreMap;
  selectedYear: number;
}) {
  const width = 264;
  const height = 84;
  const padX = 14;
  const padY = 12;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = TIMELINE_YEARS.map((yr, idx) => {
    const val = scores[yr];
    const x = padX + (idx / (TIMELINE_YEARS.length - 1)) * innerW;
    const y =
      val !== null && val !== undefined
        ? padY + ((4.0 - Math.max(1.0, Math.min(4.0, val))) / 3.0) * innerH
        : null;
    return { yr, val, x, y };
  });

  // Build contiguous polyline segments skipping null years.
  const segments: string[] = [];
  let current = '';
  for (const pt of points) {
    if (pt.y !== null) {
      current += `${current ? ' L ' : 'M '}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    } else if (current) {
      segments.push(current);
      current = '';
    }
  }
  if (current) segments.push(current);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="sparkline-svg"
      role="img"
      aria-label="2017 to 2025 Litter Index trend"
    >
      {/* Reference guide lines for 1.0 (Clean), 2.5 (Moderate), 4.0 (Heavy) */}
      <line x1={padX} y1={padY} x2={width - padX} y2={padY} className="spark-grid" />
      <line
        x1={padX}
        y1={padY + innerH / 2}
        x2={width - padX}
        y2={padY + innerH / 2}
        className="spark-grid"
      />
      <line
        x1={padX}
        y1={height - padY}
        x2={width - padX}
        y2={height - padY}
        className="spark-grid"
      />

      {segments.map((d, idx) => (
        <path key={idx} d={d} className="spark-line" />
      ))}

      {points.map((pt) => {
        if (pt.y === null) return null;
        const isCurrent = pt.yr === selectedYear;
        return (
          <circle
            key={pt.yr}
            cx={pt.x}
            cy={pt.y}
            r={isCurrent ? 4.5 : 2.6}
            fill={litterScoreToCssColor(pt.val)}
            stroke={isCurrent ? '#ffffff' : 'none'}
            strokeWidth={isCurrent ? 1.5 : 0}
          />
        );
      })}
    </svg>
  );
}

/**
 * Right-hand Entity Inspection Drawer displaying contextual analytics when the user
 * clicks a Street Block, Neighborhood Polygon, Building Parcel, or L&I Permit.
 */
export function InspectorDrawer({
  neighborhoodsData,
  buildingsData,
  permitsData,
}: InspectorDrawerProps) {
  const selectedFeature = useMapStore((s) => s.selectedFeature);
  const selectedYear = useMapStore((s) => s.selectedYear);
  const setSelectedFeature = useMapStore((s) => s.setSelectedFeature);

  // Compute Kensington baseline & selected neighborhood comparison metrics when a neighborhood is clicked.
  const neighborhoodComparison = useMemo(() => {
    if (!selectedFeature || selectedFeature.kind !== 'neighborhood') return null;

    const kensingtonFeature = neighborhoodsData?.find((f) =>
      String(f.properties.NEIGHBORHOOD ?? f.properties.MAPNAME ?? '')
        .toUpperCase()
        .includes('KENSINGTON') &&
      !String(f.properties.NEIGHBORHOOD ?? f.properties.MAPNAME ?? '')
        .toUpperCase()
        .includes('OLDE')
    );

    const selectedPoly = neighborhoodsData?.find(
      (f) =>
        String(f.properties.NEIGHBORHOOD ?? f.properties.MAPNAME ?? '').toUpperCase() ===
        selectedFeature.name.toUpperCase()
    );

    const kensingtonScores = kensingtonFeature
      ? extractAnnualScores(kensingtonFeature.properties)
      : {};

    const countInFeature = (feature: NeighborhoodFeature | undefined) => {
      if (!feature) return { newBuilds: 0, permits: 0 };
      let newBuilds = 0;
      let permits = 0;

      if (buildingsData) {
        for (const b of buildingsData) {
          if (
            b.year_built >= 2017 &&
            b.year_built <= selectedYear &&
            b.lon !== null &&
            b.lat !== null &&
            pointInNeighborhood(b.lon, b.lat, feature)
          ) {
            newBuilds++;
          }
        }
      }

      if (permitsData) {
        for (const p of permitsData) {
          if (
            p.issue_year <= selectedYear &&
            p.lon !== null &&
            p.lat !== null &&
            pointInNeighborhood(p.lon, p.lat, feature)
          ) {
            permits++;
          }
        }
      }

      return { newBuilds, permits };
    };

    return {
      selectedStats: countInFeature(selectedPoly),
      kensingtonStats: countInFeature(kensingtonFeature),
      kensingtonScore: kensingtonScores[selectedYear] ?? null,
    };
  }, [selectedFeature, neighborhoodsData, buildingsData, permitsData, selectedYear]);

  if (!selectedFeature) return null;

  return (
    <aside className="hud-panel inspector-drawer" aria-label="Feature Inspector">
      <header className="inspector-header">
        <span className="inspector-kind">{selectedFeature.kind.toUpperCase()}</span>
        <button
          type="button"
          className="close-btn"
          onClick={() => setSelectedFeature(null)}
          aria-label="Close inspector"
        >
          ✕
        </button>
      </header>

      {selectedFeature.kind === 'litterBlock' && (() => {
        const currentScore = selectedFeature.scores[selectedYear] ?? null;
        const s2017 = selectedFeature.scores[2017] ?? null;
        const s2025 = selectedFeature.scores[2025] ?? null;
        const delta = s2017 !== null && s2025 !== null ? s2025 - s2017 : null;

        return (
          <div className="inspector-body">
            <h2 className="inspector-title">{selectedFeature.hundredBlock}</h2>
            <p className="inspector-sub">{selectedFeature.neighborhood}</p>

            <div className="metric-grid">
              <div className="metric-card">
                <span className="metric-label">{selectedYear} Score</span>
                <span
                  className="metric-value"
                  style={{ color: litterScoreToCssColor(currentScore) }}
                >
                  {currentScore !== null ? currentScore.toFixed(2) : 'N/A'}
                </span>
              </div>
              <div className="metric-card">
                <span className="metric-label">2017 → 2025 Δ</span>
                <span
                  className="metric-value"
                  style={{
                    color:
                      delta === null
                        ? '#94a3b8'
                        : delta <= 0
                          ? '#10b981'
                          : '#ef4444',
                  }}
                >
                  {delta !== null
                    ? `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`
                    : 'N/A'}
                </span>
              </div>
            </div>

            <div className="sparkline-section">
              <div className="sparkline-header">
                <span>Annual Trend (2017–2025)</span>
                <span>1.0 (Clean) – 4.0 (Heavy)</span>
              </div>
              <LitterSparkline
                scores={selectedFeature.scores}
                selectedYear={selectedYear}
              />
            </div>
          </div>
        );
      })()}

      {selectedFeature.kind === 'neighborhood' && neighborhoodComparison && (
        <div className="inspector-body">
          <h2 className="inspector-title">{selectedFeature.name}</h2>
          <p className="inspector-sub">
            Compared against Kensington baseline ({selectedYear})
          </p>

          <table className="comparison-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>{selectedFeature.name}</th>
                <th>Kensington</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Litter Score</td>
                <td
                  style={{
                    color: litterScoreToCssColor(
                      selectedFeature.scores[selectedYear] ?? null
                    ),
                  }}
                >
                  {selectedFeature.scores[selectedYear]?.toFixed(2) ?? 'N/A'}
                </td>
                <td
                  style={{
                    color: litterScoreToCssColor(
                      neighborhoodComparison.kensingtonScore
                    ),
                  }}
                >
                  {neighborhoodComparison.kensingtonScore?.toFixed(2) ?? 'N/A'}
                </td>
              </tr>
              <tr>
                <td>Post-2017 Builds</td>
                <td>{neighborhoodComparison.selectedStats.newBuilds.toLocaleString()}</td>
                <td>
                  {neighborhoodComparison.kensingtonStats.newBuilds.toLocaleString()}
                </td>
              </tr>
              <tr>
                <td>L&amp;I Permits</td>
                <td>{neighborhoodComparison.selectedStats.permits.toLocaleString()}</td>
                <td>{neighborhoodComparison.kensingtonStats.permits.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>

          <div className="sparkline-section">
            <div className="sparkline-header">
              <span>Neighborhood Average (2017–2025)</span>
            </div>
            <LitterSparkline
              scores={selectedFeature.scores}
              selectedYear={selectedYear}
            />
          </div>
        </div>
      )}

      {selectedFeature.kind === 'building' && (
        <div className="inspector-body">
          <h2 className="inspector-title">{selectedFeature.location}</h2>
          <p className="inspector-sub">
            {getBuildingEraLabel(selectedFeature.yearBuilt)}
          </p>

          <dl className="detail-list">
            <div>
              <dt>Year Built</dt>
              <dd>{selectedFeature.yearBuilt}</dd>
            </div>
            <div>
              <dt>Market Value</dt>
              <dd>
                {selectedFeature.marketValue !== null
                  ? `$${Number(selectedFeature.marketValue).toLocaleString()}`
                  : 'N/A'}
              </dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{selectedFeature.categoryCodeDescription}</dd>
            </div>
          </dl>
        </div>
      )}

      {selectedFeature.kind === 'permit' && (
        <div className="inspector-body">
          <h2 className="inspector-title">{selectedFeature.address}</h2>
          <p className="inspector-sub">{selectedFeature.permitType}</p>

          <dl className="detail-list">
            <div>
              <dt>Permit #</dt>
              <dd>{selectedFeature.permitNumber}</dd>
            </div>
            <div>
              <dt>Issued Year</dt>
              <dd>{selectedFeature.issueYear}</dd>
            </div>
            <div>
              <dt>Work Type</dt>
              <dd>{selectedFeature.typeOfWork}</dd>
            </div>
            <div>
              <dt>Approved Scope</dt>
              <dd className="scope-text">{selectedFeature.approvedScopeOfWork}</dd>
            </div>
          </dl>
        </div>
      )}
    </aside>
  );
}
