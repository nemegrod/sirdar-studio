import { ASSETS, ONTOLOGY, showLayers } from '../model/rdf/layers';
import { getPresentGraph } from '../selectors';

const setLayers = (graph, shown, active) => {
  const shownGraph = showLayers(graph, shown);
  const shownIds = new Set(shownGraph.relationships.map(({ id }) => id));
  return {
    type: 'SET_LAYERS',
    shown,
    active,
    hiddenNodeIds: graph.nodes
      .filter((node) => !shown[node.layer])
      .map(({ id }) => id),
    hiddenRelationshipIds: graph.relationships
      .map(({ id }) => id)
      .filter((id) => !shownIds.has(id)),
  };
};

export const setLayerShown = (layer, isShown) => (dispatch, getState) => {
  const state = getState();
  const { shown, active } = state.rdfLayers;
  const otherLayer = layer === ONTOLOGY ? ASSETS : ONTOLOGY;
  const isLastShown = !isShown && !shown[otherLayer];
  if (shown[layer] === isShown || isLastShown) {
    return;
  }
  dispatch(
    setLayers(
      getPresentGraph(state),
      { ...shown, [layer]: isShown },
      !isShown && active === layer ? otherLayer : active
    )
  );
};

export const setActiveLayer = (layer) => (dispatch, getState) => {
  const state = getState();
  const { shown, active } = state.rdfLayers;
  if (active === layer) {
    return;
  }
  dispatch(
    setLayers(getPresentGraph(state), { ...shown, [layer]: true }, layer)
  );
};
