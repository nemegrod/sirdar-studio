import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import {
  removeArrowsProperty,
  removeTypes,
  setArrowsProperty,
} from '../../actions/graph';
import { undo } from '../../actions/history';
import { setLayerShown } from '../../actions/rdfLayers';
import { gettingGraphSucceeded } from '../../actions/storage';
import reducer from '../../reducers/index';
import { getPresentGraph, getStyledGraph } from '../../selectors';
import { constructGraphFromFile } from '../../storage/constructGraphFromFile';
import { emptyGraph } from '../Graph';
import { styleSource, withClassStyles } from './classStyle';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const node = (id, layer, style = {}) => ({
  id,
  caption: id,
  position: { x: 0, y: 0 },
  labels: [],
  properties: {},
  style,
  layer,
});
const arrow = (id, fromId, toId, type = 'rdf:type') => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
  style: {},
});

// rex is first a Dog and then a Pet, and Dog is a subclass of Animal. tom has a
// colour of its own.
const zoo = () => ({
  notation: 'RDF',
  rdf: {
    baseIri: 'http://example.org/',
    prefixes: [],
    objectProperties: [],
    followsClassStyle: true,
  },
  nodes: [
    node('dog', 'ontology', { 'node-color': '#00ff00', radius: 70 }),
    node('pet', 'ontology', {
      'node-color': '#0000ff',
      'border-color': '#ff00ff',
    }),
    node('animal', 'ontology', { 'caption-color': '#123456' }),
    node('rex', 'assets'),
    node('tom', 'assets', { 'node-color': '#ff0000' }),
  ],
  relationships: [
    arrow('r0', 'rex', 'dog'),
    arrow('r1', 'rex', 'pet'),
    arrow('r2', 'tom', 'dog'),
    arrow('r3', 'dog', 'animal', 'rdfs:subClassOf'),
  ],
  style: {},
});
// The same diagram as a version without class styles saved it
const earlierZoo = () => {
  const graph = zoo();
  delete graph.rdf.followsClassStyle;
  return graph;
};

let store;
const open = (file) => {
  store.dispatch(gettingGraphSucceeded(constructGraphFromFile(file).graph));
};
const present = () => getPresentGraph(store.getState());
const styleOf = (graph, id) => graph.nodes.find((n) => n.id === id).style;
const drawn = (id) => styleOf(getStyledGraph(store.getState()), id);
const selected = (...ids) => ({
  entities: ids.map((id) => ({ entityType: 'node', id })),
});
const set = (id, key, value) =>
  store.dispatch(setArrowsProperty(selected(id), key, value));
const unfollowed = () =>
  present().relationships.map((r) => r.unfollowed ?? null);
const reopen = () => open(JSON.parse(JSON.stringify(present())));

beforeEach(() => {
  store = createStore(reducer, applyMiddleware(thunkMiddleware));
});

it('gives each setting from the individual, otherwise from the class, and follows the class', () => {
  open(zoo());
  expect(drawn('rex')).toEqual({ 'node-color': '#00ff00', radius: 70 });
  // Own colour with the size of the class
  expect(drawn('tom')).toEqual({ 'node-color': '#ff0000', radius: 70 });

  set('dog', 'radius', 90);
  expect(drawn('rex').radius).toEqual(90);
  expect(drawn('tom')).toEqual({ 'node-color': '#ff0000', radius: 90 });
  // The setting is never stored on the individual
  expect(styleOf(present(), 'rex')).toEqual({});
  expect(styleOf(present(), 'tom')).toEqual({ 'node-color': '#ff0000' });

  store.dispatch(undo());
  expect(drawn('rex').radius).toEqual(70);
});

it('lets the first type decide, and the next one after its removal; superclasses do not count', () => {
  open(zoo());
  // Nothing from the second type, also for a key that the first one does not set
  expect(drawn('rex')).not.toHaveProperty('border-color');
  // Nothing from the superclass
  expect(drawn('rex')).not.toHaveProperty('caption-color');

  store.dispatch(removeTypes({ r0: true }));
  expect(drawn('rex')).toEqual({
    'node-color': '#0000ff',
    'border-color': '#ff00ff',
  });
  store.dispatch(undo());
  expect(drawn('rex')).toEqual({ 'node-color': '#00ff00', radius: 70 });
});

it('keeps following the class while Ontology is hidden', () => {
  open(zoo());
  store.dispatch(setLayerShown('ontology', false));
  expect(getStyledGraph(store.getState()).nodes.map((n) => n.id)).toEqual([
    'rex',
    'tom',
  ]);
  expect(drawn('rex')).toEqual({ 'node-color': '#00ff00', radius: 70 });
  set('dog', 'node-color', '#222222');
  expect(drawn('rex')['node-color']).toEqual('#222222');
});

it('follows the class again when the own setting is removed, in one undo step', () => {
  open(zoo());
  expect(styleSource(present(), 'tom', 'node-color')).toMatchObject({
    from: 'own',
    class: { id: 'dog' },
  });
  store.dispatch(removeArrowsProperty(selected('tom'), 'node-color'));
  expect(drawn('tom')['node-color']).toEqual('#00ff00');
  expect(styleSource(present(), 'tom', 'node-color')).toMatchObject({
    from: 'class',
    class: { id: 'dog' },
    value: '#00ff00',
  });
  store.dispatch(undo());
  expect(drawn('tom')['node-color']).toEqual('#ff0000');
});

it('leaves an earlier diagram as it looked until a setting changes on the class', () => {
  open(earlierZoo());
  const looksAsBefore = () => {
    expect(drawn('rex')).toEqual({});
    expect(drawn('tom')).toEqual({ 'node-color': '#ff0000' });
  };
  looksAsBefore();
  expect(present().rdf.followsClassStyle).toBe(true);
  expect(unfollowed()).toEqual([
    ['node-color', 'radius'],
    ['node-color', 'border-color'],
    ['node-color', 'radius'],
    null,
  ]);

  // Saved and opened again
  reopen();
  looksAsBefore();

  set('dog', 'radius', 90);
  expect(drawn('rex')).toEqual({ radius: 90 });
  expect(drawn('tom')).toEqual({ 'node-color': '#ff0000', radius: 90 });
  store.dispatch(undo());
  looksAsBefore();

  // A key that the class did not set is followed from the start
  set('dog', 'border-width', 9);
  expect(drawn('rex')).toEqual({ 'border-width': 9 });

  // The second type, after the first is removed: what was not changed on it is
  // still not followed
  set('pet', 'border-color', '#abcdef');
  store.dispatch(removeTypes({ r0: true }));
  expect(drawn('rex')).toEqual({ 'border-color': '#abcdef' });
});

it('adds nothing to an LPG diagram', () => {
  const file = {
    nodes: zoo().nodes.map(({ layer, ...rest }) => rest),
    relationships: zoo().relationships,
    style: emptyGraph().style,
  };
  open(file);
  const graph = present();
  expect(withClassStyles(graph)).toBe(graph);
  expect(getStyledGraph(store.getState())).toBe(graph);

  set('dog', 'radius', 90);
  store.dispatch(removeArrowsProperty(selected('tom'), 'node-color'));
  const saved = JSON.parse(JSON.stringify(present()));
  expect(Object.keys(saved).sort()).toEqual([
    'nodes',
    'relationships',
    'style',
  ]);
  for (const relationship of saved.relationships) {
    expect(Object.keys(relationship).sort()).toEqual([
      'fromId',
      'id',
      'properties',
      'style',
      'toId',
      'type',
    ]);
  }
  expect(styleOf(saved, 'rex')).toEqual({});
});
