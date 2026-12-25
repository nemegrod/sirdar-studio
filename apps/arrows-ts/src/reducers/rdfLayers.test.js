import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { handleCopy } from '../actions/export';
import { undo } from '../actions/history';
import { handlePaste, tryImport } from '../actions/import';
import { deleteSelection } from '../actions/graph';
import { setActiveLayer, setLayerShown } from '../actions/rdfLayers';
import { selectAll } from '../actions/selection';
import {
  gettingGraphSucceeded,
  newLocalStorageDiagram,
} from '../actions/storage';
import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { constructGraphFromFile } from '../storage/constructGraphFromFile';
import { getPresentGraph, getShownGraph } from '../selectors';
import reducer from './index';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});
// Placing imported nodes measures the drawing, which needs a real canvas
vi.mock('../selectors', async (importOriginal) => ({
  ...(await importOriginal()),
  getVisualGraph: () => ({ boundingBox: () => null }),
}));

const node = (id, caption, layer) => ({
  id,
  caption,
  layer,
  position: new Point(0, 0),
  labels: [],
  properties: {},
  style: {},
});
const storedGraph = {
  ...emptyGraph('RDF'),
  nodes: [node('n0', 'Dog', 'ontology'), node('n1', 'Rex', 'assets')],
  relationships: [
    {
      id: 'n0',
      fromId: 'n1',
      toId: 'n0',
      type: 'rdf:type',
      properties: {},
      style: {},
    },
  ],
};

let store;
const layers = () => store.getState().rdfLayers;
const both = { ontology: true, assets: true };

beforeEach(() => {
  store = createStore(reducer, applyMiddleware(thunkMiddleware));
  store.dispatch(gettingGraphSucceeded(storedGraph));
});

it('starts with both layers shown and Ontology active', () => {
  expect(layers()).toEqual({ shown: both, active: 'ontology' });
});

it('activates the other layer when the active one is hidden, and keeps the last one shown', () => {
  store.dispatch(setLayerShown('ontology', false));
  const onlyAssets = {
    shown: { ontology: false, assets: true },
    active: 'assets',
  };
  expect(layers()).toEqual(onlyAssets);
  store.dispatch(setLayerShown('assets', false));
  expect(layers()).toEqual(onlyAssets);
});

it('shows a hidden layer when it is made active', () => {
  store.dispatch(setLayerShown('assets', false));
  store.dispatch(setActiveLayer('assets'));
  expect(layers()).toEqual({ shown: both, active: 'assets' });
});

it('takes hidden items out of the selection and leaves the diagram unchanged', () => {
  store.dispatch(selectAll());
  store.dispatch({
    type: 'ACTIVATE_EDITING',
    editing: { entityType: 'node', id: 'n0' },
  });
  store.dispatch(setLayerShown('ontology', false));

  const { selection } = store.getState();
  expect(selection.entities).toEqual([{ entityType: 'node', id: 'n1' }]);
  expect(selection.editing).toBeUndefined();
  expect(getPresentGraph(store.getState())).toBe(storedGraph);
  expect(getShownGraph(store.getState())).toMatchObject({
    nodes: [{ id: 'n1', labels: ['Dog'] }],
    relationships: [],
  });
});

it('deletes the hidden arrows of a node, and undo brings them back in the same layers', () => {
  store.dispatch(setLayerShown('ontology', false));
  store.dispatch(selectAll());
  store.dispatch(deleteSelection());
  expect(getPresentGraph(store.getState()).relationships).toEqual([]);
  store.dispatch(undo());
  expect(getPresentGraph(store.getState())).toBe(storedGraph);
  expect(layers().shown.ontology).toBe(false);
});

it('resets when another diagram is created', () => {
  store.dispatch(setLayerShown('ontology', false));
  store.dispatch(newLocalStorageDiagram('LPG'));
  expect(layers()).toEqual({ shown: both, active: 'ontology' });
});

// Import, paste and copy, which change a diagram under the layer rules
const present = () => getPresentGraph(store.getState());
const open = (graph) => store.dispatch(gettingGraphSucceeded(graph));
const paste = (text) =>
  store.dispatch(
    handlePaste({
      clipboardData: { types: ['text/plain'], getData: () => text },
    })
  );
const copy = () => {
  let text;
  vi.stubGlobal('navigator', {
    clipboard: { writeText: async (value) => (text = value) },
  });
  store.dispatch(selectAll());
  store.dispatch(handleCopy());
  vi.unstubAllGlobals();
  return text;
};
const reopened = () =>
  constructGraphFromFile(JSON.parse(JSON.stringify(present()))).graph;
const layersOfNodes = () => present().nodes.map((n) => n.layer);

const foaf = { prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' };
const rdfFile = {
  ...storedGraph,
  rdf: {
    baseIri: 'http://zoo.org/',
    prefixes: [foaf],
    objectProperties: [],
    followsClassStyle: true,
    nodeLabels: true,
  },
};
const lpgFile = {
  nodes: [{ ...node('n0', 'Tea'), layer: undefined }],
  relationships: [],
  style: {},
};
const asText = (graph) => JSON.stringify(graph);

it('pastes a copied class, individual and type arrow with their layers, and the result opens again', () => {
  paste(copy());

  expect(layersOfNodes()).toEqual(['ontology', 'assets', 'ontology', 'assets']);
  const [, , aClass, individual] = present().nodes;
  expect(present().relationships[1]).toMatchObject({
    type: 'rdf:type',
    fromId: individual.id,
    toId: aClass.id,
  });
  expect(reopened().nodes.map((n) => n.layer)).toEqual(layersOfNodes());
  expect(reopened().relationships).toHaveLength(2);
});

it('pastes a copy into another, empty RDF diagram with its base IRI and prefixes', () => {
  open(rdfFile);
  const copied = copy();
  open(emptyGraph('RDF'));
  paste(copied);
  expect(present().rdf).toEqual(rdfFile.rdf);
  expect(layersOfNodes()).toEqual(['ontology', 'assets']);
});

it.each([
  ['LPG JSON', 'RDF', storedGraph, lpgFile, 'an LPG diagram'],
  ['RDF JSON', 'LPG', lpgFile, storedGraph, 'an RDF diagram'],
  [
    'a conflicting prefix',
    'RDF',
    rdfFile,
    {
      ...rdfFile,
      rdf: {
        ...rdfFile.rdf,
        prefixes: [{ ...foaf, namespace: 'http://other.org/' }],
      },
    },
    'The prefix “foaf”',
  ],
])(
  'refuses %s in an %s diagram and changes neither diagram nor undo state',
  (name, notation, openGraph, file, message) => {
    open(openGraph);
    const graphState = store.getState().graph;

    const result = store.dispatch(tryImport(asText(file), 100));
    expect(result.refused).toBe(true);
    expect(result.errorMessage).toContain(message);
    expect(result.errorMessage).toContain('Nothing was imported.');
    expect(store.getState().graph).toBe(graphState);

    paste(asText(file));
    expect(store.getState().applicationDialogs.pasteRefusedText).toContain(
      message
    );
    expect(store.getState().graph).toBe(graphState);
  }
);

it('takes the base IRI and prefixes into an empty diagram, in one undo step', () => {
  const emptied = emptyGraph('RDF');
  open(emptied);

  expect(store.dispatch(tryImport(asText(rdfFile), 100))).toEqual({});
  expect(present().rdf).toEqual(rdfFile.rdf);
  expect(layersOfNodes()).toEqual(['ontology', 'assets']);

  store.dispatch(undo());
  expect(present()).toEqual(emptied);
});

it('gives pasted plain text the active layer, and adds no layer in LPG', () => {
  store.dispatch(setActiveLayer('assets'));
  paste('Fido\tBella');
  expect(layersOfNodes()).toEqual(['ontology', 'assets', 'assets', 'assets']);
  expect(reopened().nodes).toHaveLength(4);

  open(lpgFile);
  paste('Fido');
  store.dispatch(tryImport('Bella', 100));
  expect(present().nodes).toHaveLength(3);
  expect(present().nodes.filter((n) => n.layer)).toEqual([]);
  expect(present()).not.toHaveProperty('rdf');
});

it('shows a hidden layer that receives nodes', () => {
  const copied = copy();
  store.dispatch(setLayerShown('assets', false));
  paste(copied);
  expect(layers().shown).toEqual(both);

  store.dispatch(setLayerShown('ontology', false));
  store.dispatch(tryImport(copied, 100));
  expect(layers().shown).toEqual(both);
  expect(present().nodes).toHaveLength(6);
});
