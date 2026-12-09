import { useEffect, useRef, type MutableRefObject } from 'react';
import * as Cesium from 'cesium';
import {
  useMapStore,
  type AnnualScoreMap,
  type CameraPresetId,
  type SelectedFeature,
} from '../store/useMapStore';
import type { BuildingPointId } from '../layers/useBuildingAgeLayer';

/**
 * Camera preset definitions for quick navigation across Kensington and bordering corridors.
 */
export const CAMERA_PRESETS: Record<
  CameraPresetId,
  {
    label: string;
    shortLabel: string;
    lon: number;
    lat: number;
    height: number;
    headingDeg: number;
    pitchDeg: number;
  }
> = {
  overview: {
    label: 'Overview (All 7 Neighborhoods)',
    shortLabel: 'Overview',
    lon: -75.122,
    lat: 39.99,
    height: 4200,
    headingDeg: 0,
    pitchDeg: -48,
  },
  frontNorris: {
    label: 'Front St & Norris Square Border',
    shortLabel: 'Front & Norris',
    lon: -75.134,
    lat: 39.983,
    height: 1100,
    headingDeg: 15,
    pitchDeg: -38,
  },
  lehighCorridor: {
    label: 'Lehigh Ave Corridor (Kensington / Port Richmond)',
    shortLabel: 'Lehigh Corridor',
    lon: -75.114,
    lat: 39.991,
    height: 1300,
    headingDeg: -10,
    pitchDeg: -40,
  },
  kAndA: {
    label: 'Kensington & Allegheny (K&A)',
    shortLabel: 'K&A',
    lon: -75.111,
    lat: 39.996,
    height: 950,
    headingDeg: 0,
    pitchDeg: -35,
  },
};

interface GlobeProps {
  viewerRef: MutableRefObject<Cesium.Viewer | null>;
  onViewerReady: (viewer: Cesium.Viewer | null) => void;
}

/**
 * Extracts a normalized SelectedFeature from a Cesium `drillPick` result array.
 *
 * Priority order ensures smaller, more specific targets (permits, building points,
 * street blocks) win over the larger enclosing neighborhood polygons when stacked.
 */
function resolvePickedFeature(
  picks: Array<{ id?: unknown; primitive?: unknown }>
): SelectedFeature | null {
  const now = Cesium.JulianDate.now();
  let buildingCandidate: SelectedFeature | null = null;
  let blockCandidate: SelectedFeature | null = null;
  let neighborhoodCandidate: SelectedFeature | null = null;

  for (const pick of picks) {
    // 1. Check PointPrimitive (Building Age layer stores metadata directly on `pick.id`).
    const rawId = pick.id as Record<string, unknown> | Cesium.Entity | undefined;
    if (rawId && typeof rawId === 'object' && 'featureKind' in rawId) {
      if (rawId.featureKind === 'building') {
        const b = rawId as unknown as BuildingPointId;
        buildingCandidate = {
          kind: 'building',
          cartodbId: b.cartodbId,
          location: b.location,
          yearBuilt: b.yearBuilt,
          marketValue: b.marketValue,
          categoryCodeDescription: b.categoryCodeDescription,
        };
      }
      continue;
    }

    // 2. Check Cesium Entity (`CustomDataSource` layers store metadata in `entity.properties`).
    if (rawId instanceof Cesium.Entity && rawId.properties) {
      const kind = rawId.properties.featureKind?.getValue(now) as string | undefined;

      if (kind === 'permit') {
        return {
          kind: 'permit',
          cartodbId: Number(rawId.properties.cartodbId?.getValue(now) ?? 0),
          permitNumber: String(rawId.properties.permitNumber?.getValue(now) ?? 'N/A'),
          address: String(rawId.properties.address?.getValue(now) ?? 'Unknown'),
          permitType: String(rawId.properties.permitType?.getValue(now) ?? 'PERMIT'),
          typeOfWork: String(rawId.properties.typeOfWork?.getValue(now) ?? 'N/A'),
          approvedScopeOfWork: String(
            rawId.properties.approvedScopeOfWork?.getValue(now) ?? ''
          ),
          issueYear: Number(rawId.properties.issueYear?.getValue(now) ?? 2017),
        };
      }

      if (kind === 'litterBlock' && !blockCandidate) {
        blockCandidate = {
          kind: 'litterBlock',
          objectId: Number(rawId.properties.objectId?.getValue(now) ?? 0),
          hundredBlock: String(
            rawId.properties.hundredBlock?.getValue(now) ?? 'Unknown Block'
          ),
          neighborhood: String(
            rawId.properties.neighborhood?.getValue(now) ?? 'Unknown'
          ),
          scores:
            (rawId.properties.scores?.getValue(now) as AnnualScoreMap | undefined) ?? {},
        };
      }

      if (kind === 'neighborhood' && !neighborhoodCandidate) {
        neighborhoodCandidate = {
          kind: 'neighborhood',
          name: String(rawId.properties.name?.getValue(now) ?? 'UNKNOWN'),
          scores:
            (rawId.properties.scores?.getValue(now) as AnnualScoreMap | undefined) ?? {},
        };
      }
    }
  }

  return buildingCandidate ?? blockCandidate ?? neighborhoodCandidate;
}

/**
 * Full-viewport CesiumJS 3D Globe component.
 * Handles Viewer lifecycle, Ion token fallback, camera preset flights, and `drillPick` inspection.
 */
export function Globe({ viewerRef, onViewerReady }: GlobeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeCameraPreset = useMapStore((s) => s.activeCameraPreset);
  const setSelectedFeature = useMapStore((s) => s.setSelectedFeature);

  useEffect(() => {
    if (!containerRef.current) return;

    const rawToken = (import.meta.env.VITE_CESIUM_ION_TOKEN ?? '').trim();
    const hasValidToken =
      rawToken.length > 0 && rawToken !== 'your_cesium_ion_token_here';

    if (hasValidToken) {
      Cesium.Ion.defaultAccessToken = rawToken;
    } else {
      console.warn(
        '[Kensington 3D] VITE_CESIUM_ION_TOKEN is missing or placeholder in .env. ' +
          'Falling back to CARTO Dark Matter / OpenStreetMap imagery without Ion terrain.'
      );
    }

    // Configure base imagery: use Ion default if token is present, otherwise CARTO Dark Matter.
    const fallbackImagery = new Cesium.UrlTemplateImageryProvider({
      url: 'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
      credit: '© OpenStreetMap contributors © CARTO',
    });

    const viewer = new Cesium.Viewer(containerRef.current, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      baseLayer: hasValidToken ? undefined : new Cesium.ImageryLayer(fallbackImagery),
    });

    // Subtle dark atmosphere and sky styling for the cartographic HUD.
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#090d16');
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0f172a');
    viewer.scene.globe.depthTestAgainstTerrain = false;

    // Fly to initial Kensington overview.
    const initial = CAMERA_PRESETS.overview;
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(
        initial.lon,
        initial.lat,
        initial.height
      ),
      orientation: {
        heading: Cesium.Math.toRadians(initial.headingDeg),
        pitch: Cesium.Math.toRadians(initial.pitchDeg),
        roll: 0,
      },
    });

    // Register ScreenSpaceEventHandler for multi-layer `drillPick` entity inspection.
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(
      (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
        const picks = viewer.scene.drillPick(movement.position, 12);
        const resolved = resolvePickedFeature(picks);
        setSelectedFeature(resolved);
      },
      Cesium.ScreenSpaceEventType.LEFT_CLICK
    );

    viewerRef.current = viewer;
    onViewerReady(viewer);

    return () => {
      handler.destroy();
      onViewerReady(null);
      viewerRef.current = null;
      if (!viewer.isDestroyed()) {
        viewer.destroy();
      }
    };
  }, [viewerRef, onViewerReady, setSelectedFeature]);

  // Smoothly fly the camera whenever the user selects a quick camera preset.
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    const preset = CAMERA_PRESETS[activeCameraPreset];
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(preset.lon, preset.lat, preset.height),
      orientation: {
        heading: Cesium.Math.toRadians(preset.headingDeg),
        pitch: Cesium.Math.toRadians(preset.pitchDeg),
        roll: 0,
      },
      duration: 1.4,
    });
  }, [activeCameraPreset, viewerRef]);

  return <div ref={containerRef} className="cesium-container" />;
}
