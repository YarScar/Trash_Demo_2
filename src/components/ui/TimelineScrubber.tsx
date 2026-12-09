import { useEffect } from 'react';
import {
  MAX_YEAR,
  MIN_YEAR,
  TIMELINE_YEARS,
  useMapStore,
} from '../../store/useMapStore';

/**
 * Persistent bottom timeline scrubber (2017–2025) with Play/Pause animation.
 * Advances one year every 1.2 seconds when playing, updating all Cesium layers
 * strictly in-memory at 60fps.
 */
export function TimelineScrubber() {
  const selectedYear = useMapStore((s) => s.selectedYear);
  const isPlaying = useMapStore((s) => s.isPlaying);
  const setSelectedYear = useMapStore((s) => s.setSelectedYear);
  const stepYear = useMapStore((s) => s.stepYear);
  const togglePlay = useMapStore((s) => s.togglePlay);

  useEffect(() => {
    if (!isPlaying) return;

    const timer = window.setInterval(() => {
      stepYear();
    }, 1200);

    return () => window.clearInterval(timer);
  }, [isPlaying, stepYear]);

  return (
    <section className="hud-panel timeline-bar" aria-label="Timeline Scrubber">
      <button
        type="button"
        className={`play-button ${isPlaying ? 'is-playing' : ''}`}
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause timeline' : 'Play timeline'}
      >
        {isPlaying ? '❚❚ Pause' : '▶ Play'}
      </button>

      <div className="timeline-track-wrap">
        <input
          type="range"
          min={MIN_YEAR}
          max={MAX_YEAR}
          step={1}
          value={selectedYear}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="timeline-slider"
          aria-label="Select year from 2017 to 2025"
        />
        <div className="timeline-ticks">
          {TIMELINE_YEARS.map((yr) => (
            <button
              key={yr}
              type="button"
              className={`tick-btn ${yr === selectedYear ? 'is-active' : ''}`}
              onClick={() => setSelectedYear(yr)}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      <div className="timeline-active-year" aria-live="polite">
        <span className="year-label">YEAR</span>
        <span className="year-value">{selectedYear}</span>
      </div>
    </section>
  );
}
