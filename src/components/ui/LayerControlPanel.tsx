import { useMapStore, type LayerKey } from '../../store/useMapStore';

export interface LayerStatusMap {
  litterBlocks: { isLoading: boolean; isError: boolean; count: number };
  neighborhoods: { isLoading: boolean; isError: boolean };
  buildingAge: { isLoading: boolean; isError: boolean; count: number };
  permits: { isLoading: boolean; isError: boolean; count: number };
}

interface LayerControlPanelProps {
  statuses: LayerStatusMap;
}

const LAYER_META: Array<{
  key: LayerKey;
  title: string;
  subtitle: string;
}> = [
  {
    key: 'litterBlocks',
    title: 'Block-Level Litter Index',
    subtitle: '2017–2025 street centerline scores (1.0–4.0)',
  },
  {
    key: 'neighborhoods',
    title: 'Neighborhood Extrusions',
    subtitle: '7-neighborhood boundaries & annual averages',
  },
  {
    key: 'buildingAge',
    title: 'Building Age (OPA Parcels)',
    subtitle: 'Historic rowhomes vs. post-2017 infill',
  },
  {
    key: 'permits',
    title: 'L&I Construction Permits',
    subtitle: 'Cumulative building, demo & zoning spikes',
  },
];

/**
 * Floating top-left HUD drawer providing zero-latency visibility toggles
 * for all four Cesium layers along with compact color legends.
 */
export function LayerControlPanel({ statuses }: LayerControlPanelProps) {
  const layerVisibility = useMapStore((s) => s.layerVisibility);
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const selectedYear = useMapStore((s) => s.selectedYear);

  return (
    <aside className="hud-panel layer-panel" aria-label="Thematic Layers">
      <header className="panel-header">
        <div>
          <p className="panel-eyebrow">Philadelphia Open Data</p>
          <h1 className="panel-title">Kensington 3D Visualizer</h1>
        </div>
        <span className="year-pill">{selectedYear}</span>
      </header>

      <div className="layer-list">
        {LAYER_META.map((layer) => {
          const checked = layerVisibility[layer.key];
          const status = statuses[layer.key];

          return (
            <div key={layer.key} className="layer-item">
              <label className="layer-toggle">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleLayer(layer.key)}
                />
                <span className="toggle-track" aria-hidden="true" />
                <div className="layer-text">
                  <span className="layer-name">
                    {layer.title}
                    {status.isLoading && <span className="badge-loading">Loading…</span>}
                    {status.isError && <span className="badge-error">Error</span>}
                  </span>
                  <span className="layer-subtitle">{layer.subtitle}</span>
                </div>
              </label>

              {layer.key === 'litterBlocks' && checked && (
                <div className="legend-gradient">
                  <div className="gradient-bar" />
                  <div className="gradient-labels">
                    <span>1.0 Clean</span>
                    <span>2.5 Mod</span>
                    <span>4.0 Heavy</span>
                  </div>
                </div>
              )}

              {layer.key === 'buildingAge' && checked && (
                <div className="legend-swatches">
                  <span>
                    <i style={{ background: '#c26d53' }} /> &lt;1940
                  </span>
                  <span>
                    <i style={{ background: '#7b8794' }} /> 1940–09
                  </span>
                  <span>
                    <i style={{ background: '#38bdf8' }} /> 2010–16
                  </span>
                  <span>
                    <i style={{ background: '#facc15' }} /> 2017+
                  </span>
                </div>
              )}

              {layer.key === 'permits' && checked && (
                <div className="legend-swatches">
                  <span>
                    <i style={{ background: '#22d3ee' }} /> Res.
                  </span>
                  <span>
                    <i style={{ background: '#a855f7' }} /> Comm.
                  </span>
                  <span>
                    <i style={{ background: '#f43f5e' }} /> Demo
                  </span>
                  <span>
                    <i style={{ background: '#fb923c' }} /> Zoning
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
