import { useMapStore, type CameraPresetId } from '../../store/useMapStore';
import { CAMERA_PRESETS } from '../Globe';

const PRESET_ORDER: CameraPresetId[] = [
  'overview',
  'frontNorris',
  'lehighCorridor',
  'kAndA',
];

/**
 * Floating quick-jump bar for flying smoothly to key Kensington & border corridors.
 */
export function CameraPresetsBar() {
  const activeCameraPreset = useMapStore((s) => s.activeCameraPreset);
  const setActiveCameraPreset = useMapStore((s) => s.setActiveCameraPreset);

  return (
    <nav className="hud-panel camera-bar" aria-label="Quick Camera Presets">
      <span className="camera-bar-label">Fly To</span>
      <div className="camera-buttons">
        {PRESET_ORDER.map((id) => {
          const preset = CAMERA_PRESETS[id];
          const isActive = activeCameraPreset === id;
          return (
            <button
              key={id}
              type="button"
              title={preset.label}
              className={`camera-btn ${isActive ? 'is-active' : ''}`}
              onClick={() => setActiveCameraPreset(id)}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
