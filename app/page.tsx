"use client";

import { useEffect } from "react";
import "./viewer-ui.css";

export default function ModelViewerPage() {
  useEffect(() => {
    let cancelled = false;
    void import("./viewer").then(({ initViewer, disposeViewer }) => {
      if (cancelled) {
        disposeViewer();
        return;
      }
      initViewer();
    });
    return () => {
      cancelled = true;
      void import("./viewer").then(({ disposeViewer }) => disposeViewer());
    };
  }, []);

  return (
    <>
      <div id="drop-overlay">DROP .GLB / .GLTF FILES HERE</div>
      <div id="canvas-container"></div>

      <div id="ui-panel">
        <div className="title-bar">
          <span>ISO-VIEWER 95</span>
          <div style={{ width: 10, height: 10, background: '#c0c0c0', boxShadow: 'inset 1px 1px white, inset -1px -1px black' }}>X</div>
        </div>

        <div className="controls">
          <div className="control-group">
            <label>1. Export Settings</label>
            <input type="text" id="export-name" defaultValue="building" placeholder="Asset Name" />
            <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
              <label style={{ fontSize: 9, alignSelf: 'center' }}>Start Facing:</label>
              <select id="start-orientation" style={{ flex: 1, fontSize: 10 }}>
                <option value="0">South</option>
                <option value="1">West</option>
                <option value="2">North</option>
                <option value="3">East</option>
              </select>
            </div>
          </div>

          <div className="control-group">
            <label>2. Upload Model</label>
            <input type="file" id="file-input" accept=".glb,.gltf" multiple />
            <div style={{ fontSize: 9, color: '#555', marginTop: 2 }}>(Drag & Drop supported)</div>
            <div id="loading">LOADING...</div>
          </div>

          <div className="control-group">
            <label>3. Model Scale</label>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <button id="scale-dec" style={{ width: 24, padding: 0 }}>-</button>
              <input type="range" id="scale-slider" min="0.01" max="100.0" step="0.01" defaultValue="1.0" style={{ flex: 1 }} />
              <button id="scale-inc" style={{ width: 24, padding: 0 }}>+</button>
              <input type="number" id="scale-input" min="0.01" max="100.0" step="0.01" defaultValue="1.0" style={{ width: 50, fontSize: 10 }} />
            </div>
            <button id="fit-btn" style={{ marginTop: 5 }}>Fit Footprint (To Floor Size)</button>
          </div>

          <div className="control-group">
            <label>4. Model Position</label>
            <div className="btn-row">
              <button id="double-btn">Double Width</button>
              <button id="double-depth-btn">Double Depth</button>
            </div>
            <div className="btn-row">
              <button id="rot-model-ccw-btn">Rot Model -90°</button>
              <button id="rot-model-cw-btn">Rot Model +90°</button>
            </div>
            <div style={{ display: 'flex', gap: 5, marginTop: 5, alignItems: 'center' }}>
              <span style={{ fontSize: 10, width: 15, fontWeight: 'bold' }}>X:</span>
              <button id="pos-x-dec" style={{ width: 20 }}>-</button>
              <input type="number" id="pos-x-input" defaultValue="0" step="0.1" style={{ flex: 1, fontSize: 10 }} />
              <button id="pos-x-inc" style={{ width: 20 }}>+</button>
            </div>
            <div style={{ display: 'flex', gap: 5, marginTop: 2, alignItems: 'center' }}>
              <span style={{ fontSize: 10, width: 15, fontWeight: 'bold' }}>Z:</span>
              <button id="pos-z-dec" style={{ width: 20 }}>-</button>
              <input type="number" id="pos-z-input" defaultValue="0" step="0.1" style={{ flex: 1, fontSize: 10 }} />
              <button id="pos-z-inc" style={{ width: 20 }}>+</button>
            </div>
            <div style={{ display: 'flex', gap: 5, marginTop: 2, alignItems: 'center' }}>
              <span style={{ fontSize: 10, width: 15, fontWeight: 'bold' }}>Y:</span>
              <button id="pos-y-dec" style={{ width: 20 }}>-</button>
              <input type="number" id="pos-y-input" defaultValue="0" step="0.1" style={{ flex: 1, fontSize: 10 }} />
              <button id="pos-y-inc" style={{ width: 20 }}>+</button>
            </div>
            <div className="btn-row" style={{ marginTop: 5 }}>
              <button id="center-btn">Center</button>
              <button id="align-front-btn">Align Front (Bottom)</button>
            </div>
          </div>

          <div className="control-group">
            <label>5. View Control</label>
            <button id="snap-iso-btn">Reset Camera (Iso)</button>
          </div>

          <div className="control-group">
            <label>6. Floor Layout</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
                <span>Size (Tiles):</span>
                <span id="grid-val" className="value-display">3x3</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ width: 20, fontSize: 10 }}>W:</span>
                <input type="range" id="grid-w-slider" min="1" max="15" step="1" defaultValue="3" />
              </div>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ width: 20, fontSize: 10 }}>D:</span>
                <input type="range" id="grid-d-slider" min="1" max="15" step="1" defaultValue="3" />
              </div>
            </div>
          </div>

          <div className="control-group" style={{ background: '#e0e0e0', padding: 5, border: '1px dashed #808080' }}>
            <label>7. Standard Tile Width</label>
            <div className="res-grid">
              <button data-res="32" className="res-btn active">32</button>
              <button data-res="64" className="res-btn">64</button>
              <button data-res="128" className="res-btn">128</button>
              <button data-res="256" className="res-btn">256</button>
              <button data-res="512" className="res-btn">512</button>
            </div>
            <div className="res-grid" style={{ marginTop: 2, gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <button data-res="44" className="res-btn">44</button>
              <button data-res="88" className="res-btn">88</button>
              <button data-res="176" className="res-btn">176 (x88)</button>
            </div>
          </div>

          <div className="control-group" style={{ background: '#e0e0ff', padding: 5, border: '1px dashed #808080' }}>
            <label>8. Lighting & Shader</label>
            <select id="shader-select" defaultValue="plastic" style={{ marginBottom: 5 }}>
              <option value="toon">Toon Shader</option>
              <option value="plastic">Plastic</option>
              <option value="standard">Realistic</option>
            </select>
            <select id="lighting-select" defaultValue="90s" style={{ marginBottom: 5 }}>
              <option value="90s">90s Bright (Default)</option>
              <option value="sc4">SimCity 4 Style</option>
              <option value="neutral">Studio Neutral</option>
              <option value="sunset">Sunset</option>
              <option value="night">Cyber Night</option>
            </select>
            <div className="control-group">
              <label style={{ fontSize: 9 }}>Sun Angle</label>
              <input type="range" id="light-angle-slider" min="0" max="6.28" step="0.1" defaultValue="0.5" />
            </div>
            <div className="control-group">
              <label style={{ fontSize: 9 }}>Sun Intensity</label>
              <input type="range" id="light-int-slider" min="0" max="5.0" step="0.1" defaultValue="2.0" />
            </div>
            <div className="control-group">
              <label style={{ fontSize: 9 }}>Shadow Brightness</label>
              <input type="range" id="shadow-int-slider" min="0" max="2.0" step="0.1" defaultValue="1.0" />
            </div>
            <div className="control-group">
              <label style={{ fontSize: 9 }}>Fill Intensity (Diffusion)</label>
              <input type="range" id="fill-int-slider" min="0" max="2.0" step="0.1" defaultValue="0.5" />
            </div>
            <div className="control-group" id="cell-steps-control" style={{ display: 'none' }}>
              <label style={{ fontSize: 9 }}>Cell Steps: <span id="cell-steps-val">3</span></label>
              <input type="range" id="cell-steps-slider" min="2" max="16" step="1" defaultValue="3" />
            </div>
          </div>

          <div className="control-group">
            <label>9. Lot Rotation (Swaps W/D): <span id="orientation-label">South</span></label>
            <div className="btn-row">
              <button id="rot-ccw-btn">-90° (CW)</button>
              <button id="rot-cw-btn">+90° (CCW)</button>
            </div>
            <label style={{ fontSize: 9, marginTop: 5 }}>Manual Model Rotation</label>
            <input type="range" id="rotate-slider" min="0" max="6.28" step="0.1" defaultValue="0.78" />
          </div>

          <div className="control-group">
            <label>Tile Color</label>
            <input type="color" id="tile-color" defaultValue="#4caf50" />
          </div>

          <div className="control-group">
            <button id="anim-btn">Toggle Spin</button>
            <button
              id="export-btn"
              className="action-btn"
              type="button"
              title="Exports a 512×512 PNG (cropped from the internal render). Load a model first."
            >
              Export PNG (512×512)
            </button>
            <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
              <select id="slice-size-select" style={{ width: '50%', fontSize: 10 }}>
                <option value="1">1x1 Tiles</option>
                <option value="2">2x2 Chunks</option>
                <option value="4">4x4 Chunks</option>
              </select>
              <button
                id="slice-btn"
                className="action-btn"
                type="button"
                style={{ border: "2px dashed #000080", width: "50%" }}
                title="ZIP of per-tile PNGs; uses §7 tile width for sizing."
              >
                Slice ZIP
              </button>
            </div>
          </div>

          <div className="instruction">
            Click & Drag to Rotate Camera<br />
            Scroll to Zoom Pixels
          </div>
        </div>
      </div>
    </>
  );
}
