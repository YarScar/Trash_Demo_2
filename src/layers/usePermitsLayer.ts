import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Cesium from 'cesium';
import { fetchPermits, type LiPermitRow } from '../api/phillyCarto';

/**
 * Color and spike height mapping for L&I permit types:
 * - Residential / Commercial Building Permits -> 35m tall vertical spikes
 * - Demolition / Zoning Permits -> 20m vertical spikes
 */
function getPermitStyle(permitType: string | null): {
  color: Cesium.Color;
  heightMeters: number;
} {
  switch (permitType) {
    case 'RESIDENTIAL BUILDING PERMIT':
      return {
        color: Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.92),
        heightMeters: 35,
      };
    case 'COMMERCIAL BUILDING PERMIT':
      return {
        color: Cesium.Color.fromCssColorString('#a855f7').withAlpha(0.92),
        heightMeters: 35,
      };
    case 'DEMOLITION PERMIT':
      return {
        color: Cesium.Color.fromCssColorString('#f43f5e').withAlpha(0.92),
        heightMeters: 20,
      };
    case 'ZONING PERMIT':
    default:
      return {
        color: Cesium.Color.fromCssColorString('#fb923c').withAlpha(0.88),
        heightMeters: 20,
      };
  }
}

function populatePermitsDataSource(
  dataSource: Cesium.CustomDataSource,
  rows: LiPermitRow[],
  initialYear: number
): void {
  dataSource.entities.suspendEvents();
  dataSource.entities.removeAll();

  for (const row of rows) {
    if (
      row.lon === null ||
      row.lat === null ||
      !Number.isFinite(row.lon) ||
      !Number.isFinite(row.lat)
    ) {
      continue;
    }

    const { color, heightMeters } = getPermitStyle(row.permittype);
    const issueYear = Number(row.issue_year) || 2017;

    dataSource.entities.add({
      id: `permit-${row.cartodb_id}`,
      show: issueYear <= initialYear,
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights([
          row.lon,
          row.lat,
          0,
          row.lon,
          row.lat,
          heightMeters,
        ]),
        width: 3,
        material: new Cesium.ColorMaterialProperty(color),
      },
      properties: new Cesium.PropertyBag({
        featureKind: 'permit',
        cartodbId: row.cartodb_id,
        permitNumber: row.permitnumber ?? 'N/A',
        address: row.address ?? 'Unknown Address',
        permitType: row.permittype ?? 'PERMIT',
        typeOfWork: row.typeofwork ?? 'N/A',
        approvedScopeOfWork: row.approvedscopeofwork ?? 'No scope description provided.',
        issueYear,
      }),
    });
  }

  dataSource.entities.resumeEvents();
}

/**
 * React hook managing the L&I Active Construction & Demolition Permits layer.
 * Renders vertical 3D spikes that accumulate cumulatively as `selectedYear` advances.
 */
export function usePermitsLayer(
  viewer: Cesium.Viewer | null,
  selectedYear: number,
  isVisible: boolean
) {
  const dataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  const query = useQuery({
    queryKey: ['permits'],
    queryFn: fetchPermits,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    const ds = new Cesium.CustomDataSource('permits');
    ds.show = isVisible;
    viewer.dataSources.add(ds);
    dataSourceRef.current = ds;

    return () => {
      if (!viewer.isDestroyed()) {
        viewer.dataSources.remove(ds, true);
      }
      dataSourceRef.current = null;
    };
  }, [viewer]);

  useEffect(() => {
    const ds = dataSourceRef.current;
    if (!ds || !query.data) return;
    populatePermitsDataSource(ds, query.data, selectedYearRef.current);
  }, [query.data, viewer]);

  // Filter cumulative permits up to `selectedYear` in-place.
  useEffect(() => {
    const ds = dataSourceRef.current;
    if (!ds || !query.data) return;

    const entities = ds.entities.values;
    ds.entities.suspendEvents();
    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      const issueYear = entity.properties?.issueYear?.getValue(
        Cesium.JulianDate.now()
      ) as number | undefined;
      if (typeof issueYear === 'number') {
        entity.show = issueYear <= selectedYear;
      }
    }
    ds.entities.resumeEvents();
  }, [selectedYear, query.data]);

  useEffect(() => {
    if (dataSourceRef.current) {
      dataSourceRef.current.show = isVisible;
    }
  }, [isVisible]);

  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    count: query.data?.length ?? 0,
  };
}
