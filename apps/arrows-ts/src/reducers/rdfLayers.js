import { ASSETS, ONTOLOGY } from '../model/rdf/layers';
import { RDF } from '../model/rdf/notation';

const openedDiagram = {
  shown: { [ONTOLOGY]: true, [ASSETS]: true },
  active: ONTOLOGY,
};

// A new RDF diagram starts with an individual (FR-037)
const newRdfDiagram = { ...openedDiagram, active: ASSETS };

export default function rdfLayers(state = newRdfDiagram, action) {
  switch (action.type) {
    case 'SET_LAYERS':
      return { shown: action.shown, active: action.active };

    case 'NEW_LOCAL_STORAGE_DIAGRAM':
      return action.notation === RDF ? newRdfDiagram : openedDiagram;

    case 'GETTING_GRAPH_SUCCEEDED':
    case 'SAVE_AS_LOCAL_STORAGE_DIAGRAM':
      return openedDiagram;

    default:
      return state;
  }
}
