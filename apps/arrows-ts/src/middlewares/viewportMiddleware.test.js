import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { toggleInspector, windowResized } from '../actions/applicationLayout';
import {
  createNode,
  deleteSelection,
  duplicateSelection,
  moveNodesEndDrag,
} from '../actions/graph';
import { gettingGraphSucceeded } from '../actions/storage';
import { importText } from '../actions/turtleImport';
import { toggleSelection } from '../actions/selection';
import {
  enterViewMode,
  leaveViewMode,
  setViewDensity,
} from '../actions/viewMode';
import { adjustViewport } from '../actions/viewTransformation';
import { fitView, panBy, zoomBySteps } from '../actions/zoom';
import { emptyGraph } from '../model/Graph';
import { canvasPadding, computeCanvasSize } from '../model/applicationLayout';
import { Point } from '../model/Point';
import { RDF } from '../model/rdf/notation';
import { Vector } from '../model/Vector';
import reducer from '../reducers';
import { getVisualGraph } from '../selectors';
import { viewModeMiddleware } from './viewModeMiddleware';
import {
  calculateViewportTranslation,
  viewportMiddleware,
} from './viewportMiddleware';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    measureText: (text) => ({ width: text.length * 10 }),
  });
});

const node = (id, x, y) => ({
  id,
  position: new Point(x, y),
  caption: '',
  labels: [],
  properties: {},
  style: {},
});
const lpg = () => ({
  ...emptyGraph(),
  nodes: [node('n0', -600, 0), node('n1', 600, 0)],
});

const start = (graph = lpg()) => {
  const store = createStore(
    reducer,
    applyMiddleware(thunkMiddleware, viewModeMiddleware, viewportMiddleware)
  );
  store.dispatch(gettingGraphSucceeded(graph));
  return store;
};
const view = (store) => store.getState().viewTransformation;
const fitted = (store) => {
  const { scale, translateVector } = calculateViewportTranslation(
    getVisualGraph(store.getState()),
    computeCanvasSize(store.getState().applicationLayout)
  );
  return { scale, offset: { dx: translateVector.dx, dy: translateVector.dy } };
};
// A view that no automatic fit would give
const misplace = (store) => store.dispatch(adjustViewport(0.11, 7, 9));
const select = (store, id) =>
  store.dispatch(toggleSelection([{ entityType: 'node', id }], 'replace'));
const drag = (store, id, x, y) =>
  store.dispatch(moveNodesEndDrag([{ nodeId: id, position: new Point(x, y) }]));
const frames = (ms) => vi.advanceTimersByTime(ms);

const changes = {
  'an added node': (store) => store.dispatch(createNode()),
  'a duplicated node': (store) => {
    select(store, 'n0');
    store.dispatch(duplicateSelection());
  },
  'a deleted node': (store) => {
    select(store, 'n0');
    store.dispatch(deleteSelection());
  },
  'a resized window': (store) => store.dispatch(windowResized(900, 600)),
  'the hidden panel': (store) => store.dispatch(toggleInspector()),
  'a dropped node': (store) => {
    drag(store, 'n0', -200, 0);
    frames(2000);
  },
  'view mode, its layout, slider and exit': (store) => {
    store.dispatch(enterViewMode());
    frames(10000);
    store.dispatch(setViewDensity(90));
    frames(10000);
    store.dispatch(leaveViewMode());
  },
};

beforeEach(() =>
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
      'Date',
    ],
  })
);
afterEach(() => vi.useRealTimers());

for (const [name, change] of Object.entries(changes)) {
  it(`keeps a view that the user has placed through ${name}`, () => {
    const store = start();
    misplace(store);
    store.dispatch(panBy(new Vector(30, 20)));
    const placed = view(store);
    change(store);
    expect(view(store)).toBe(placed);
  });

  it(`fits by itself again after Fit at ${name}`, () => {
    const store = start();
    store.dispatch(zoomBySteps(3));
    store.dispatch(fitView());
    misplace(store);
    change(store);
    expect(view(store)).toMatchObject(fitted(store));
  });
}

it('follows the layout again after Fit in view mode', () => {
  const store = start();
  store.dispatch(enterViewMode());
  frames(10000);
  store.dispatch(panBy(new Vector(50, 0)));
  const placed = view(store);
  store.dispatch(setViewDensity(100));
  frames(10000);
  expect(view(store)).toBe(placed);
  store.dispatch(fitView());
  store.dispatch(setViewDensity(0));
  frames(10000);
  expect(view(store)).toMatchObject(fitted(store));
});

it('fits again when another diagram opens', () => {
  const store = start();
  store.dispatch(zoomBySteps(3));
  store.dispatch(gettingGraphSucceeded(lpg()));
  expect(store.getState().viewPlacement.byUser).toBe(false);
  expect(view(store)).toMatchObject(fitted(store));
});

it('ends two node drags within a second where Fit would', () => {
  const store = start();
  const before = view(store).scale;
  drag(store, 'n0', -300, 0);
  frames(300);
  expect(view(store).scale).toBeGreaterThan(before);
  expect(view(store).scale).toBeLessThan(fitted(store).scale);
  drag(store, 'n1', 0, 0);
  frames(3000);
  expect(view(store)).toMatchObject(fitted(store));
});

it('stops the animation of a drag when the user pans or presses Fit', () => {
  for (const take of [panBy(new Vector(40, 0)), fitView()]) {
    const store = start();
    misplace(store);
    drag(store, 'n0', -900, 0);
    frames(300);
    store.dispatch(take);
    const placed = view(store);
    frames(3000);
    expect(view(store)).toBe(placed);
  }
});

it('does not count a pan or zoom while nothing is drawn', () => {
  const store = start(emptyGraph(RDF));
  store.dispatch(panBy(new Vector(2000, 2000)));
  store.dispatch(zoomBySteps(2));
  expect(store.getState().viewPlacement.byUser).toBe(false);
  store.dispatch(createNode());
  expect(view(store)).toMatchObject(fitted(store));
});

// The added node, as it lies on the canvas
const addNode = (store) => {
  store.dispatch(createNode());
  const visual = Object.values(getVisualGraph(store.getState()).nodes);
  const added = visual[visual.length - 1];
  return {
    added,
    others: visual.slice(0, -1),
    centre: view(store).transform(added.position),
    radius: added.radius * view(store).scale,
  };
};
const expectVisible = (store, { centre, radius }) => {
  const { width, height } = computeCanvasSize(
    store.getState().applicationLayout
  );
  expect(centre.x - radius).toBeGreaterThanOrEqual(canvasPadding - 1e-6);
  expect(centre.x + radius).toBeLessThanOrEqual(width - canvasPadding + 1e-6);
  expect(centre.y - radius).toBeGreaterThanOrEqual(canvasPadding - 1e-6);
  expect(centre.y + radius).toBeLessThanOrEqual(height - canvasPadding + 1e-6);
};

it('adds a node in the visible part, on no other node', () => {
  const store = start();
  for (let i = 0; i < 3; i++) store.dispatch(zoomBySteps(3));
  const placed = view(store);
  for (let i = 0; i < 2; i++) {
    const result = addNode(store);
    expect(view(store)).toBe(placed);
    expectVisible(store, result);
    for (const other of result.others) {
      expect(
        result.added.position.vectorFrom(other.position).distance()
      ).toBeGreaterThanOrEqual(result.added.radius + other.radius + 20);
    }
  }
});

it('adds a node in the visible part where there is no room', () => {
  const store = start();
  for (let i = 0; i < 18; i++) store.dispatch(zoomBySteps(1));
  addNode(store);
  addNode(store);
  addNode(store);
  expectVisible(store, addNode(store));
});

it('adds a node below the drawing when the app fits by itself', () => {
  const store = start();
  expect(addNode(store).added.position).toMatchObject({ x: -600, y: 300 });
  store.dispatch(panBy(new Vector(10, 10)));
  store.dispatch(fitView());
  expect(addNode(store).added.position).toMatchObject({ x: -600, y: 600 });
});

const turtle = (name) => `@prefix : <http://example.org/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
${Array.from({ length: 40 }, (_, i) => `:${name}${i} a owl:Class .`).join(
  '\n'
)}`;
const importTurtle = (store, name = 'C') =>
  store.dispatch(importText(turtle(name), 100));

it('keeps a view that the user has placed through a Turtle import', () => {
  const store = start(emptyGraph(RDF));
  importTurtle(store);
  store.dispatch(panBy(new Vector(30, 20)));
  const placed = view(store);
  importTurtle(store, 'D');
  expect(store.getState().graph.present.nodes).toHaveLength(80);
  expect(view(store)).toBe(placed);
});

it('fits a first Turtle import, also after a pan of the empty canvas', () => {
  const store = start(emptyGraph(RDF));
  store.dispatch(panBy(new Vector(2000, 2000)));
  importTurtle(store);
  expect(view(store)).toMatchObject(fitted(store));
  misplace(store);
  importTurtle(store, 'D');
  expect(view(store)).toMatchObject(fitted(store));
});
