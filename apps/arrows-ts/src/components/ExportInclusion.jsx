import React from 'react';
import { RDF } from '../model/rdf/notation';

const shownLayersText = ({ ontology, assets }) => {
  if (ontology && assets) {
    return 'Includes: Ontology and Assets.';
  }
  return ontology
    ? 'Includes: Ontology only. Assets is hidden.'
    : 'Includes: Assets only. Ontology is hidden.';
};

export const ExportInclusion = ({
  format,
  notation,
  shownLayers,
  viewModeActive,
}) => {
  const isPicture = format === 'png' || format === 'svg';
  return (
    <>
      {notation === RDF && (
        <p>
          {isPicture || format === 'turtle'
            ? shownLayersText(shownLayers)
            : 'Contains the whole diagram, also hidden layers.'}
        </p>
      )}
      {viewModeActive && (
        <p>
          {isPicture
            ? 'Shows the layout of view mode, without pin markers.'
            : 'Uses the drawn positions, not the view layout.'}
        </p>
      )}
    </>
  );
};
