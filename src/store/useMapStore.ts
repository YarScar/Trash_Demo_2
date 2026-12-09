import { create } from 'zustand';

/**
 * Valid timeline years supported by the Philadelphia Litter Index & L&I Permit datasets.
 */
export const MIN_YEAR = 2017;
export const MAX_YEAR = 2025;
export const TIMELINE_YEARS = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025] as const;

/**
 * Identifiers for the four toggleable 3D map layers.
 */
export type LayerKey = 'litterBlocks' | 'neighborhoods' | 'buildingAge' | 'permits';

/**
 * Named camera viewpoints for quick navigation across Kensington and bordering corridors.
 */
export type CameraPresetId = 'overview' | 'frontNorris' | 'lehighCorridor' | 'kAndA';

/**
 * Annual Litter Index score map keyed by year (2017-2025).
 * A `null` value indicates the City did not collect a score for that block/year.
 */
export type AnnualScoreMap = Record<number, number | null>;

/**
 * Discriminated union representing whatever 3D entity or primitive the user clicked on the globe.
 */
export type SelectedFeature =
  | {
      kind: 'litterBlock';
      objectId: number;
      hundredBlock: string;
      neighborhood: string;
      scores: AnnualScoreMap;
    }
  | {
      kind: 'neighborhood';
      name: string;
      scores: AnnualScoreMap;
    }
  | {
      kind: 'building';
      cartodbId: number;
      location: string;
      yearBuilt: number;
      marketValue: number | null;
      categoryCodeDescription: string;
    }
  | {
      kind: 'permit';
      cartodbId: number;
      permitNumber: string;
      address: string;
      permitType: string;
      typeOfWork: string;
      approvedScopeOfWork: string;
      issueYear: number;
    };

/**
 * Global UI & map state managed by Zustand.
 * Keeping timeline state, layer toggles, and selection outside React Query
 * ensures 60fps scrubbing without triggering unnecessary data refetches.
 */
interface MapState {
  selectedYear: number;
  isPlaying: boolean;
  layerVisibility: Record<LayerKey, boolean>;
  selectedFeature: SelectedFeature | null;
  activeCameraPreset: CameraPresetId;

  setSelectedYear: (year: number) => void;
  stepYear: () => void;
  togglePlay: () => void;
  setIsPlaying: (playing: boolean) => void;
  toggleLayer: (layer: LayerKey) => void;
  setSelectedFeature: (feature: SelectedFeature | null) => void;
  setActiveCameraPreset: (preset: CameraPresetId) => void;
}

export const useMapStore = create<MapState>((set) => ({
  selectedYear: 2017,
  isPlaying: false,
  layerVisibility: {
    litterBlocks: true,
    neighborhoods: true,
    buildingAge: true,
    permits: true,
  },
  selectedFeature: null,
  activeCameraPreset: 'overview',

  setSelectedYear: (year) =>
    set({
      selectedYear: Math.max(MIN_YEAR, Math.min(MAX_YEAR, year)),
    }),

  stepYear: () =>
    set((state) => ({
      selectedYear: state.selectedYear >= MAX_YEAR ? MIN_YEAR : state.selectedYear + 1,
    })),

  togglePlay: () =>
    set((state) => ({
      isPlaying: !state.isPlaying,
    })),

  setIsPlaying: (playing) => set({ isPlaying: playing }),

  toggleLayer: (layer) =>
    set((state) => ({
      layerVisibility: {
        ...state.layerVisibility,
        [layer]: !state.layerVisibility[layer],
      },
    })),

  setSelectedFeature: (feature) => set({ selectedFeature: feature }),

  setActiveCameraPreset: (preset) => set({ activeCameraPreset: preset }),
}));
