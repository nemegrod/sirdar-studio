import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import {
  createNode,
  deleteSelection,
  setArrowsProperty,
  setNodeCaption,
} from '../actions/graph';
import { redo, undo } from '../actions/history';
import { handlePaste } from '../actions/import';
import { mouseDown, mouseMove, mouseUp, wheel } from '../actions/mouse';
import { setLayerShown } from '../actions/rdfLayers';
import { toggleInspector } from '../actions/applicationLayout';
import { toggleSelection } from '../actions/selection';
import {
  gettingGraphSucceeded,
  newLocalStorageDiagram,
} from '../actions/storage';
import {
  enterViewMode,
  keepLayout,
  leaveViewMode,
  setViewDensity,
} from '../actions/viewMode';
import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import { RDF } from '../model/rdf/notation';
import reducer from '../reducers';
import { getPresentGraph, getVisualGraph } from '../selectors';
import { getUndoRedoAvailability } from '../selectors/history';
import { viewModeMiddleware } from './viewModeMiddleware';
import { viewportMiddleware } from './viewportMiddleware';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    measureText: (text) => ({ width: text.length * 10 }),
  });
});

const node = (id, x, y, more) => ({
  id,
  position: new Point(x, y),
  caption: '',
  labels: [],
  properties: {},
  style: {},
  ...more,
});

const lpg = () => ({
  ...emptyGraph(),
  nodes: [node('n0', 0, 0), node('n1', 20, 0), node('n2', 0, 30)],
  relationships: [
    { id: 'r0', fromId: 'n0', toId: 'n1', type: '', properties: {}, style: {} },
  ],
});

const startApp = (graph = lpg()) => {
  const store = createStore(
    reducer,
    applyMiddleware(thunkMiddleware, viewModeMiddleware, viewportMiddleware)
  );
  store.dispatch(gettingGraphSucceeded(graph));
  return store;
};

let frames;
const untilRest = () => {
  while (frames.length > 0) {
    frames.shift()();
  }
};
const viewMode = (store) => store.getState().viewMode;
const present = (store) => getPresentGraph(store.getState());
const drawn = (store) =>
  Object.fromEntries(
    present(store).nodes.map(({ id, position }) => [id, position])
  );
const selectNode = (store, id) =>
  store.dispatch(toggleSelection([{ entityType: 'node', id }], 'replace'));
const caption = (store, id, text) =>
  store.dispatch(
    setNodeCaption({ entities: [{ entityType: 'node', id }] }, text)
  );
const onCanvas = (store, id) => {
  const state = store.getState();
  return state.viewTransformation.transform(
    getVisualGraph(state).nodes[id].position
  );
};
const drag = (store, id, vector) => {
  const from = onCanvas(store, id);
  store.dispatch(mouseDown(from));
  store.dispatch(mouseMove(from.translate(vector)));
  store.dispatch(mouseUp());
};
const markerOf = (store, id) => {
  const state = store.getState();
  const { position, radius } = getVisualGraph(state).nodes[id];
  return state.viewTransformation.transform(
    position.translate(new Vector(radius, 0).rotate(-Math.PI / 4))
  );
};

beforeEach(() => {
  frames = [];
  let time = 0;
  vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => (frames.length = 0));
  vi.spyOn(performance, 'now').mockImplementation(() => (time += 1000 / 60));
});

it('leaves the diagram alone during layout, drag, pin and slider', () => {
  const store = startApp();
  const before = store.getState().graph;
  store.dispatch(enterViewMode());
  untilRest();
  expect(viewMode(store)).toMatchObject({ active: true, moving: false });
  expect(viewMode(store).positions.n0).not.toEqual(drawn(store).n0);

  drag(store, 'n0', new Vector(60, 40));
  store.dispatch(setViewDensity(90));
  untilRest();
  expect(viewMode(store).pins).toEqual({ n0: true });
  expect(store.getState().graph).toBe(before);
});

it('pins only by a drag and unpins by a click on the marker', () => {
  const store = startApp();
  store.dispatch(toggleInspector());
  store.dispatch(enterViewMode());
  untilRest();

  store.dispatch(mouseDown(onCanvas(store, 'n1')));
  expect(store.getState().applicationLayout.inspectorVisible).toBe(false);
  store.dispatch(mouseUp());
  expect(store.getState().applicationLayout.inspectorVisible).toBe(true);
  expect(viewMode(store).pins).toEqual({});

  drag(store, 'n0', new Vector(60, 0));
  untilRest();
  const selection = store.getState().selection;
  const pinnedAt = viewMode(store).positions.n0;
  selectNode(store, 'n2');

  store.dispatch(mouseDown(markerOf(store, 'n0')));
  store.dispatch(mouseMove(markerOf(store, 'n0').translate(new Vector(9, 0))));
  store.dispatch(mouseUp());
  expect(viewMode(store).pins).toEqual({ n0: true });

  store.dispatch(mouseDown(markerOf(store, 'n0')));
  store.dispatch(mouseUp());
  expect(viewMode(store).pins).toEqual({});
  expect(store.getState().selection.entities).toEqual([
    { entityType: 'node', id: 'n2' },
  ]);
  expect(selection.entities).toEqual([{ entityType: 'node', id: 'n0' }]);
  untilRest();
  expect(viewMode(store).positions.n0).not.toEqual(pinnedAt);
});

it('stops edit-only actions but not a caption or size change', () => {
  const store = startApp();
  store.dispatch(enterViewMode());
  untilRest();
  const before = present(store);
  selectNode(store, 'n0');
  store.dispatch(deleteSelection());
  store.dispatch(createNode());
  const getData = vi.fn(() => 'pasted text');
  store.dispatch(
    handlePaste({ clipboardData: { types: ['text/plain'], getData } })
  );
  expect(present(store)).toBe(before);
  expect(getData).not.toHaveBeenCalled();

  caption(store, 'n0', 'Camp');
  expect(present(store).nodes[0].caption).toEqual('Camp');
  expect(frames).toHaveLength(0);

  store.dispatch(setArrowsProperty(store.getState().selection, 'radius', 90));
  expect(frames).toHaveLength(1);
});

it('keeps the layout as one undo step', () => {
  const store = startApp();
  const drawnBefore = drawn(store);
  store.dispatch(enterViewMode());
  untilRest();
  const { positions } = viewMode(store);
  store.dispatch(keepLayout());
  expect(viewMode(store).active).toBe(false);
  expect(drawn(store)).toEqual(positions);
  expect(store.getState().graph.past).toHaveLength(1);
  store.dispatch(undo());
  expect(drawn(store)).toEqual(drawnBefore);
});

it('adds no undo step if nothing has moved', () => {
  const store = startApp();
  store.dispatch(enterViewMode());
  store.dispatch(keepLayout());
  expect(store.getState().graph.past).toHaveLength(0);
  expect(frames).toHaveLength(0);
});

it('leaves hidden nodes out of the layout and lets shown ones join', () => {
  const store = startApp({
    ...emptyGraph(RDF),
    nodes: [
      node('c0', 0, 0, { layer: 'ontology' }),
      node('c1', 10, 0, { layer: 'ontology' }),
      node('a0', 0, 10, { layer: 'assets' }),
    ],
  });
  store.dispatch(setLayerShown('assets', false));
  store.dispatch(enterViewMode());
  untilRest();
  expect(Object.keys(viewMode(store).positions)).toEqual(['c0', 'c1']);

  store.dispatch(setLayerShown('assets', true));
  untilRest();
  expect(viewMode(store).positions.a0).toBeDefined();
  store.dispatch(setLayerShown('assets', false));
  untilRest();
  store.dispatch(keepLayout());
  expect(drawn(store).a0).toEqual(new Point(0, 10));
  expect(drawn(store).c0).not.toEqual(new Point(0, 0));
});

it('limits undo and redo to the visit', () => {
  const store = startApp();
  const available = () => getUndoRedoAvailability(store.getState());
  caption(store, 'n0', 'before');
  store.dispatch(enterViewMode());
  untilRest();
  expect(available()).toEqual({ canUndo: false, canRedo: false });
  store.dispatch(undo());
  expect(present(store).nodes[0].caption).toEqual('before');

  caption(store, 'n0', 'during');
  const { positions } = viewMode(store);
  store.dispatch(undo());
  store.dispatch(undo());
  expect(present(store).nodes[0].caption).toEqual('before');
  expect(available()).toEqual({ canUndo: false, canRedo: true });
  store.dispatch(redo());
  expect(viewMode(store).positions).toBe(positions);

  store.dispatch(leaveViewMode());
  store.dispatch(undo());
  store.dispatch(undo());
  expect(present(store).nodes[0].caption).toEqual('');
});

it('starts every visit from the drawn positions with free nodes', () => {
  const store = startApp();
  const visit = () => {
    store.dispatch(enterViewMode());
    expect(viewMode(store)).toMatchObject({
      positions: {},
      pins: {},
      density: 50,
    });
    untilRest();
    return viewMode(store).positions;
  };
  const first = visit();
  drag(store, 'n0', new Vector(200, 0));
  store.dispatch(setViewDensity(100));
  store.dispatch(leaveViewMode());
  expect(frames).toHaveLength(0);
  expect(visit()).toEqual(first);
});

it('leaves view mode when another diagram opens', () => {
  const store = startApp();
  store.dispatch(enterViewMode());
  store.dispatch(newLocalStorageDiagram('LPG'));
  expect(viewMode(store).active).toBe(false);
  expect(frames).toHaveLength(0);
});

it('does not scroll a canvas without nodes', () => {
  const store = startApp(emptyGraph(RDF));
  const before = store.getState();
  store.dispatch(wheel(new Vector(0, 5)));
  expect(store.getState()).toBe(before);
});

it('draws moved nodes as new ones at the same place', () => {
  const graph = lpg();
  const style = { 'caption-position': 'outside' };
  graph.nodes[0] = node('n0', 0, 0, { caption: 'Outside', style });
  graph.nodes[1] = node('n1', 20, 0, { caption: 'Too', style });
  const store = startApp(graph);
  store.dispatch(enterViewMode());
  untilRest();
  const boxes = () =>
    Object.values(getVisualGraph(store.getState()).nodes).map((visualNode) =>
      visualNode.boundingBox()
    );
  const inViewMode = boxes();
  store.dispatch(keepLayout());
  expect(boxes()).toEqual(inViewMode);
});
