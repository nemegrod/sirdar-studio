import React from 'react';
import { Segment } from 'semantic-ui-react';
import { ASSETS, ONTOLOGY } from '../model/rdf/layers';

export const layerNames = { [ONTOLOGY]: 'Ontology', [ASSETS]: 'Assets' };
const layers = [ONTOLOGY, ASSETS];

// The panel is three columns, so that the radio buttons can be one group
const column = { display: 'flex', flexDirection: 'column', gap: 4 };
const centred = { ...column, alignItems: 'center' };
const cell = { display: 'flex', alignItems: 'center', height: 22 };
const heading = { ...cell, fontSize: '0.85em', color: '#666' };
const input = { width: 15, height: 15, margin: 0, accentColor: '#2185d0' };

// The difference between a class and an individual on the canvas (UX-C1)
// A class drawn as a table has the glyph of its own form (UX-T4)
const Glyph = ({ layer, classTables }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    {layer === ONTOLOGY && classTables ? (
      <>
        <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="currentColor" />
        <line x1="1.5" y1="5.5" x2="14.5" y2="5.5" stroke="currentColor" />
      </>
    ) : (
      <>
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" />
        {layer === ONTOLOGY ? (
          <circle cx="8" cy="8" r="4" fill="none" stroke="currentColor" />
        ) : null}
      </>
    )}
  </svg>
);

export const LayerPanel = ({
  shown,
  active,
  classTables,
  onShownChange,
  onActivate,
}) => (
  <Segment
    role="group"
    aria-label="Layers"
    data-own-keys
    style={{
      position: 'absolute',
      left: 12,
      bottom: 12,
      margin: 0,
      padding: '8px 12px',
    }}
  >
    <strong style={{ display: 'block', marginBottom: 4 }}>Layers</strong>
    <div style={{ display: 'flex', gap: 12 }}>
      <div style={centred}>
        <span style={heading}>Shown</span>
        {layers.map((layer) => {
          const isLastShown = shown[layer] && layers.every(
            (other) => other === layer || !shown[other]
          );
          return (
            <span
              key={layer}
              style={cell}
              title={isLastShown ? 'At least one layer is shown' : undefined}
            >
              <input
                type="checkbox"
                aria-label={`Show ${layerNames[layer]}`}
                checked={shown[layer]}
                disabled={isLastShown}
                onChange={(event) => onShownChange(layer, event.target.checked)}
                style={input}
              />
            </span>
          );
        })}
      </div>
      <div style={centred} role="radiogroup" aria-label="Active layer">
        <span style={heading}>Active</span>
        {layers.map((layer) => (
          <span key={layer} style={cell}>
            <input
              type="radio"
              name="active-layer"
              aria-label={`Make ${layerNames[layer]} active`}
              checked={active === layer}
              onChange={() => onActivate(layer)}
              style={input}
            />
          </span>
        ))}
      </div>
      <div style={column}>
        {/* Keeps the names level with their rows */}
        <span style={heading} />
        {layers.map((layer) => (
          <span key={layer} style={{ ...cell, gap: 6 }}>
            <Glyph layer={layer} classTables={classTables} />
            {layerNames[layer]}
          </span>
        ))}
      </div>
    </div>
  </Segment>
);
