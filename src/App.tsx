import { useCallback, useRef, useState } from 'react';
import type * as Cesium from 'cesium';
import { Globe } from './components/Globe';
import { LayerControlPanel } from './components/ui/LayerControlPanel';
import { TimelineScrubber } from './components/ui/TimelineScrubber';
import { CameraPresetsBar } from './components/ui/CameraPresetsBar';
import { InspectorDrawer } from './components/ui/InspectorDrawer';
import { useMapStore } from './store/useMapStore';
import { useLitterBlocksLayer } from './layers/useLitterBlocksLayer';
import { useNeighborhoodsLayer } from './layers/useNeighborhoodsLayer';
import { useBuildingAgeLayer } from './layers/useBuildingAgeLayer';
import { usePermitsLayer } from './layers/usePermitsLayer';

/**
 * Top-level application component coordinating the Cesium Viewer instance,
 * the four thematic 3D data layers, and the floating cartographic HUD overlays.
 */
export default function App() {
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const [viewer, setViewer] = useState<Cesium.Viewer | null>(null);

  const selectedYear = useMapStore((s) => s.selectedYear);
  const layerVisibility = useMapStore((s) => s.layerVisibility);

  const handleViewerReady = useCallback((v: Cesium.Viewer | null) => {
    setViewer(v);
  }, []);

  // Attach all four thematic Cesium layers to the Viewer.
  const litterBlocks = useLitterBlocksLayer(
    viewer,
    selectedYear,
    layerVisibility.litterBlocks
  );
  const neighborhoods = useNeighborhoodsLayer(
    viewer,
    selectedYear,
    layerVisibility.neighborhoods
  );
  const buildingAge = useBuildingAgeLayer(
    viewer,
    selectedYear,
    layerVisibility.buildingAge
  );
  const permits = usePermitsLayer(
    viewer,
    selectedYear,
    layerVisibility.permits
  );

  // Collect any per-layer API errors so the user sees a non-blocking banner
  // while the 3D globe and remaining layers stay interactive.
  const apiErrors: string[] = [];
  if (litterBlocks.isError) apiErrors.push('Litter Index Blocks');
  if (neighborhoods.isError) apiErrors.push('Neighborhoods');
  if (buildingAge.isError) apiErrors.push('OPA Building Age');
  if (permits.isError) apiErrors.push('L&I Permits');

  return (
    <main className="app-root">
      <Globe viewerRef={viewerRef} onViewerReady={handleViewerReady} />

      <LayerControlPanel
        statuses={{
          litterBlocks: {
            isLoading: litterBlocks.isLoading,
            isError: litterBlocks.isError,
            count: litterBlocks.count,
          },
          neighborhoods: {
            isLoading: neighborhoods.isLoading,
            isError: neighborhoods.isError,
          },
          buildingAge: {
            isLoading: buildingAge.isLoading,
            isError: buildingAge.isError,
            count: buildingAge.count,
          },
          permits: {
            isLoading: permits.isLoading,
            isError: permits.isError,
            count: permits.count,
          },
        }}
      />

      <CameraPresetsBar />

      {apiErrors.length > 0 && (
        <div className="hud-panel error-banner" role="alert">
          Failed to load: {apiErrors.join(', ')}. Other layers remain interactive.
        </div>
      )}

      <InspectorDrawer
        neighborhoodsData={neighborhoods.data}
        buildingsData={buildingAge.data}
        permitsData={permits.data}
      />

      <TimelineScrubber />
    </main>
  );
}
