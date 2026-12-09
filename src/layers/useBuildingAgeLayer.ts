import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Cesium from 'cesium';
import { fetchBuildingAge, type OpaPropertyRow } from '../api/phillyCarto';

/**
 * Era color palette contrasting historic rowhome/industrial fabric against modern infill:
 * - Pre-1940: Warm Terracotta (#c26d53)
 * - 1940-2009: Muted Slate (#7b8794)
 * - 2010-2016: Soft Cyan (#38bdf8)
 * - 2017-Present: Electric Gold (#facc15)
 */
const ERA_PRE_1940 = Cesium.Color.fromCssColorString('#c26d53').withAlpha(0.85);
const ERA_MID_CENTURY = Cesium.Color.fromCssColorString('#7b8794').withAlpha(0.75);
const ERA_EARLY_SPILLOVER = Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.9);
const ERA_MODERN_INFILL = Cesium.Color.fromCssColorString('#facc15').withAlpha(0.98);

export function getBuildingEraLabel(yearBuilt: number): string {
  if (yearBuilt < 1940) return 'Pre-1940 Historic Stock';
  if (yearBuilt <= 2009) return '1940–2009 Mid/Late-Century';
  if (yearBuilt <= 2016) return '2010–2016 Early Spillover';
  return '2017–Present Gentrification Infill';
}

function getBuildingEraColor(yearBuilt: number): Cesium.Color {
  if (yearBuilt < 1940) return ERA_PRE_1940;
  if (yearBuilt <= 2009) return ERA_MID_CENTURY;
  if (yearBuilt <= 2016) return ERA_EARLY_SPILLOVER;
  return ERA_MODERN_INFILL;
}

/**
 * Metadata attached to each `PointPrimitive.id` so `scene.drillPick` can identify
 * the clicked property in O(1) without maintaining an auxiliary lookup map.
 */
export interface BuildingPointId {
  featureKind: 'building';
  cartodbId: number;
  location: string;
  yearBuilt: number;
  marketValue: number | null;
  categoryCodeDescription: string;
}

/**
 * Populates a Cesium `PointPrimitiveCollection` with up to 15,000 OPA parcels.
 *
 * Why `PointPrimitiveCollection` instead of `CustomDataSource`?
 * Individual Cesium `Entity` objects carry heavy property-bag and reactive overhead.
 * `PointPrimitiveCollection` batches all 15,000 points into a single WebGL draw call,
 * preserving 60fps pan/zoom and instant year-scrubber filtering.
 */
function populateBuildingPoints(
  collection: Cesium.PointPrimitiveCollection,
  rows: OpaPropertyRow[],
  initialYear: number
): void {
  collection.removeAll();

  for (const row of rows) {
    if (
      row.lon === null ||
      row.lat === null ||
      !Number.isFinite(row.lon) ||
      !Number.isFinite(row.lat)
    ) {
      continue;
    }

    const isModernInfill = row.year_built >= 2017;
    const metadata: BuildingPointId = {
      featureKind: 'building',
      cartodbId: row.cartodb_id,
      location: row.location ?? 'Unknown Address',
      yearBuilt: row.year_built,
      marketValue: row.market_value ?? null,
      categoryCodeDescription: row.category_code_description ?? 'Property',
    };

    collection.add({
      position: Cesium.Cartesian3.fromDegrees(row.lon, row.lat, 1.0),
      color: getBuildingEraColor(row.year_built),
      pixelSize: isModernInfill ? 5.5 : 3.5,
      // Properties built after the selected timeline year are hidden until the scrubber reaches them.
      show: row.year_built <= initialYear,
      id: metadata,
    });
  }
}

/**
 * React hook managing the OPA Building Age PointPrimitiveCollection layer.
 */
export function useBuildingAgeLayer(
  viewer: Cesium.Viewer | null,
  selectedYear: number,
  isVisible: boolean
) {
  const collectionRef = useRef<Cesium.PointPrimitiveCollection | null>(null);
  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  const query = useQuery({
    queryKey: ['buildingAge'],
    queryFn: fetchBuildingAge,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    const collection = new Cesium.PointPrimitiveCollection();
    collection.show = isVisible;
    viewer.scene.primitives.add(collection);
    collectionRef.current = collection;

    return () => {
      if (!viewer.isDestroyed()) {
        viewer.scene.primitives.remove(collection);
      }
      collectionRef.current = null;
    };
  }, [viewer]);

  useEffect(() => {
    const collection = collectionRef.current;
    if (!collection || !query.data) return;
    populateBuildingPoints(collection, query.data, selectedYearRef.current);
  }, [query.data, viewer]);

  // Dynamically toggle post-2017 infill visibility as the user scrubs years.
  useEffect(() => {
    const collection = collectionRef.current;
    if (!collection || !query.data) return;

    const len = collection.length;
    for (let i = 0; i < len; i++) {
      const point = collection.get(i);
      const meta = point.id as BuildingPointId | undefined;
      if (meta) {
        point.show = meta.yearBuilt <= selectedYear;
      }
    }
  }, [selectedYear, query.data]);

  useEffect(() => {
    if (collectionRef.current) {
      collectionRef.current.show = isVisible;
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
