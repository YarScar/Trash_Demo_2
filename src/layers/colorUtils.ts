import * as Cesium from 'cesium';

/**
 * Litter Index diverging color stops:
 * - 1.0: Emerald Green (#10b981) — little to no litter
 * - 2.5: Amber (#f59e0b) — moderate litter
 * - 4.0: Crimson Red (#ef4444) — heavy dumping
 */
const EMERALD = Cesium.Color.fromCssColorString('#10b981');
const AMBER = Cesium.Color.fromCssColorString('#f59e0b');
const CRIMSON = Cesium.Color.fromCssColorString('#ef4444');
const MUTED_GRAY = Cesium.Color.fromCssColorString('#64748b');

/**
 * Maps a Philadelphia Litter Index score (1.0 - 4.0) to a Cesium.Color.
 * Uses linear color interpolation (`Cesium.Color.lerp`) across the two halves
 * of the diverging scale so subtle block-by-block gradients remain visible.
 */
export function litterScoreToCesiumColor(
  score: number | null | undefined,
  alpha = 1.0
): Cesium.Color {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return MUTED_GRAY.withAlpha(alpha);
  }

  const clamped = Math.max(1.0, Math.min(4.0, score));
  const result = new Cesium.Color();

  if (clamped <= 2.5) {
    const t = (clamped - 1.0) / 1.5;
    Cesium.Color.lerp(EMERALD, AMBER, t, result);
  } else {
    const t = (clamped - 2.5) / 1.5;
    Cesium.Color.lerp(AMBER, CRIMSON, t, result);
  }

  result.alpha = alpha;
  return result;
}

/**
 * Returns a CSS hex/rgba string for a Litter Index score, used in HUD badges and SVG charts.
 */
export function litterScoreToCssColor(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return '#64748b';
  }
  if (score <= 1.75) return '#10b981';
  if (score <= 2.5) return '#84cc16';
  if (score <= 3.25) return '#f59e0b';
  return '#ef4444';
}
