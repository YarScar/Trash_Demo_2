import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Cesium from 'cesium';
import {
  extractAnnualScores,
  fetchNeighborhoods,
  type NeighborhoodFeature,
} from '../api/phillyArcGis';
import { litterScoreToCesiumColor } from './colorUtils';
import type { AnnualScoreMap } from '../store/useMapStore';

/**
 * Converts a GeoJSON polygon ring array (`[exteriorRing, ...holeRings]`) into a
 * Cesium `PolygonHierarchy` suitable for 3D extrusion.
 */
function buildPolygonHierarchy(rings: number[][][]): Cesium.PolygonHierarchy | null {
  if (!rings.length || rings[0].length < 3) return null;

  const toCartesian = (ring: number[][]) => {
    const flat: number[] = [];
    for (const pt of ring) {
      if (pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
        flat.push(pt[0], pt[1]);
      }
    }
    return Cesium.Cartesian3.fromDegreesArray(flat);
  };

  const exterior = toCartesian(rings[0]);
  if (exterior.length < 3) return null;

  const holes = rings
    .slice(1)
    .map((hole) => new Cesium.PolygonHierarchy(toCartesian(hole)))
    .filter((h) => h.positions.length >= 3);

  return new Cesium.PolygonHierarchy(exterior, holes);
}

/**
 * Computes an approximate centroid [lon, lat] for placing a neighborhood's floating label.
 */
function computeExteriorCentroid(ring: number[][]): [number, number] {
  if (!ring.length) return [-75.122, 39.99];
  let sumLon = 0;
  let sumLat = 0;
  for (const pt of ring) {
    sumLon += pt[0];
    sumLat += pt[1];
  }
  return [sumLon / ring.length, sumLat / ring.length];
}

function formatNeighborhoodLabel(name: string, score: number | null): string {
  const scoreText = score !== null ? score.toFixed(2) : 'N/A';
  return `${name}\nAvg: ${scoreText}`;
}

/**
 * Populates the `neighborhoods` CustomDataSource with 3D extruded polygons and
 * centered billboard labels for Kensington and its six comparison neighborhoods.
 */
function populateNeighborhoodsDataSource(
  dataSource: Cesium.CustomDataSource,
  features: NeighborhoodFeature[],
  initialYear: number
): void {
  dataSource.entities.suspendEvents();
  dataSource.entities.removeAll();

  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom) continue;

    const props = feature.properties;
    const name = String(
      props.NEIGHBORHOOD ?? props.MAPNAME ?? props.NAME ?? 'UNKNOWN'
    );
    const scores = extractAnnualScores(props);
    const initialScore = scores[initialYear] ?? null;
    const extrudedHeight = (initialScore ?? 1.0) * 60;
    const fillColor = litterScoreToCesiumColor(initialScore, 0.28);

    const polygons: number[][][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates as number[][][]]
        : (geom.coordinates as number[][][][]);

    let largestRing: number[][] = [];

    for (let i = 0; i < polygons.length; i++) {
      const hierarchy = buildPolygonHierarchy(polygons[i]);
      if (!hierarchy) continue;

      if (polygons[i][0].length > largestRing.length) {
        largestRing = polygons[i][0];
      }

      dataSource.entities.add({
        id: `neighborhood-${name}-${i}`,
        polygon: {
          hierarchy,
          height: 0,
          extrudedHeight,
          material: new Cesium.ColorMaterialProperty(fillColor),
          outline: true,
          outlineColor: Cesium.Color.WHITE.withAlpha(0.5),
          outlineWidth: 1.5,
        },
        properties: new Cesium.PropertyBag({
          featureKind: 'neighborhood',
          name,
          scores,
        }),
      });
    }

    if (largestRing.length > 0) {
      const [lon, lat] = computeExteriorCentroid(largestRing);
      dataSource.entities.add({
        id: `neighborhood-label-${name}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, extrudedHeight + 45),
        label: {
          text: formatNeighborhoodLabel(name, initialScore),
          font: '600 13px Inter, system-ui, sans-serif',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          scaleByDistance: new Cesium.NearFarScalar(1500, 1.0, 14000, 0.55),
        },
        properties: new Cesium.PropertyBag({
          featureKind: 'neighborhood',
          name,
          scores,
        }),
      });
    }
  }

  dataSource.entities.resumeEvents();
}

/**
 * React hook managing the 3D extruded Neighborhood Boundaries & Averages layer.
 * Extrusion height scales dynamically (`score * 60` meters) as the user scrubs years.
 */
export function useNeighborhoodsLayer(
  viewer: Cesium.Viewer | null,
  selectedYear: number,
  isVisible: boolean
) {
  const dataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  const query = useQuery({
    queryKey: ['neighborhoods'],
    queryFn: fetchNeighborhoods,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;

    const ds = new Cesium.CustomDataSource('neighborhoods');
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
    populateNeighborhoodsDataSource(ds, query.data, selectedYearRef.current);
  }, [query.data, viewer]);

  // Update extrusion heights, polygon tint, and floating label text when selectedYear changes.
  useEffect(() => {
    const ds = dataSourceRef.current;
    if (!ds || !query.data) return;

    const entities = ds.entities.values;
    ds.entities.suspendEvents();
    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (!entity.properties) continue;

      const scores = entity.properties.scores?.getValue(Cesium.JulianDate.now()) as
        | AnnualScoreMap
        | undefined;
      const name = entity.properties.name?.getValue(Cesium.JulianDate.now()) as
        | string
        | undefined;
      const score = scores ? (scores[selectedYear] ?? null) : null;
      const extrudedHeight = (score ?? 1.0) * 60;

      if (entity.polygon) {
        entity.polygon.extrudedHeight = new Cesium.ConstantProperty(extrudedHeight);
        entity.polygon.material = new Cesium.ColorMaterialProperty(
          litterScoreToCesiumColor(score, 0.28)
        );
      }

      if (entity.label && name) {
        entity.label.text = new Cesium.ConstantProperty(
          formatNeighborhoodLabel(name, score)
        );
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
  };
}
