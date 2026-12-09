import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Cesium from 'cesium';
import {
  extractAnnualScores,
  fetchLitterBlocks,
  type LitterBlockFeature,
} from '../api/phillyArcGis';
import { litterScoreToCesiumColor } from './colorUtils';
import type { AnnualScoreMap } from '../store/useMapStore';

/**
 * Helper to flatten an array of [lon, lat] pairs into a Cesium Cartesian3 array
 * elevated slightly (2.5m) above the WGS84 ellipsoid to avoid z-fighting with ground imagery
 * and extruded neighborhood polygons.
 */
function coordsToCartesian3(coords: number[][]): Cesium.Cartesian3[] {
  const flat: number[] = [];
  for (const pt of coords) {
    if (pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      flat.push(pt[0], pt[1], 2.5);
    }
  }
  return Cesium.Cartesian3.fromDegreesArrayHeights(flat);
}

/**
 * Builds Cesium Polyline entities inside a CustomDataSource for all street segments.
 * Each entity stores its full 2017-2025 score map in `entity.properties` so that
 * scrubbing the timeline updates colors in-place without reconstructing geometry.
 */
function populateLitterBlocksDataSource(
  dataSource: Cesium.CustomDataSource,
  features: LitterBlockFeature[],
  initialYear: number
): void {
  // Suspend entity change events during bulk insertion for faster initial load.
  dataSource.entities.suspendEvents();
  dataSource.entities.removeAll();

  const dashedGrayMaterial = new Cesium.PolylineDashMaterialProperty({
    color: Cesium.Color.fromCssColorString('#64748b').withAlpha(0.55),
    dashLength: 12,
  });

  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom) continue;

    const props = feature.properties;
    const scores = extractAnnualScores(props);
    const initialScore = scores[initialYear] ?? null;
    const initialMaterial =
      initialScore !== null
        ? new Cesium.ColorMaterialProperty(litterScoreToCesiumColor(initialScore, 0.92))
        : dashedGrayMaterial;

    const lineStrings: number[][][] =
      geom.type === 'LineString'
        ? [geom.coordinates as number[][]]
        : (geom.coordinates as number[][][]);

    for (let i = 0; i < lineStrings.length; i++) {
      const positions = coordsToCartesian3(lineStrings[i]);
      if (positions.length < 2) continue;

      dataSource.entities.add({
        id: `litter-block-${props.OBJECTID}-${i}`,
        polyline: {
          positions,
          width: 3.5,
          material: initialMaterial,
        },
        properties: new Cesium.PropertyBag({
          featureKind: 'litterBlock',
          objectId: props.OBJECTID,
          hundredBlock: props.HUNDRED_BLOCK ?? 'Unknown Block',
          neighborhood: props.NEIGHBORHOOD ?? 'Unknown',
          scores,
        }),
      });
    }
  }

  dataSource.entities.resumeEvents();
}

/**
 * React hook managing the Philadelphia Litter Index Block-Level 3D Polyline layer.
 *
 * - Fetches paginated GeoJSON once via React Query (`staleTime: Infinity`).
 * - Attaches a dedicated `Cesium.CustomDataSource` to the Viewer.
 * - Mutates `polyline.material` in-place when `selectedYear` changes for 60fps scrubbing.
 * - Toggles `dataSource.show` instantaneously when `isVisible` changes.
 */
export function useLitterBlocksLayer(
  viewer: Cesium.Viewer | null,
  selectedYear: number,
  isVisible: boolean
) {
  const dataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  const query = useQuery({
    queryKey: ['litterBlocks'],
    queryFn: fetchLitterBlocks,
    staleTime: Infinity,
  });

  // Create and attach the CustomDataSource once the Cesium Viewer is ready.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    const ds = new Cesium.CustomDataSource('litterBlocks');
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

  // Populate entities once when API data arrives.
  useEffect(() => {
    const ds = dataSourceRef.current;
    if (!ds || !query.data) return;
    populateLitterBlocksDataSource(ds, query.data, selectedYearRef.current);
  }, [query.data, viewer]);

  // Recolor existing polylines in-place when selectedYear changes (zero geometry rebuild).
  useEffect(() => {
    const ds = dataSourceRef.current;
    if (!ds || !query.data) return;

    const dashedGrayMaterial = new Cesium.PolylineDashMaterialProperty({
      color: Cesium.Color.fromCssColorString('#64748b').withAlpha(0.55),
      dashLength: 12,
    });

    const entities = ds.entities.values;
    ds.entities.suspendEvents();
    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (!entity.polyline || !entity.properties) continue;

      const scoresProp = entity.properties.scores;
      const scores = scoresProp?.getValue(Cesium.JulianDate.now()) as
        | AnnualScoreMap
        | undefined;
      const score = scores ? (scores[selectedYear] ?? null) : null;

      entity.polyline.material =
        score !== null
          ? new Cesium.ColorMaterialProperty(litterScoreToCesiumColor(score, 0.92))
          : dashedGrayMaterial;
    }
    ds.entities.resumeEvents();
  }, [selectedYear, query.data]);

  // Toggle visibility without removing or rebuilding entities.
  useEffect(() => {
    if (dataSourceRef.current) {
      dataSourceRef.current.show = isVisible;
    }
  }, [isVisible]);

  return {
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    count: query.data?.length ?? 0,
  };
}
