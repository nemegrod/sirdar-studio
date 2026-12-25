import {
  leaveViewMode,
  setViewDensity,
  unpinAllNodes,
  unpinNode,
  viewNodeDragged,
  viewPositionsUpdated,
} from '../actions/viewMode';
import viewMode from './viewMode';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const enter = { type: 'ENTER_VIEW_MODE', undoFloor: 2, futureAtEntry: [] };
const endDrag = { type: 'END_DRAG' };
const run = (...actions) => actions.reduce(viewMode, undefined);
const initial = run({ type: 'INIT' });
const pinned = [
  enter,
  viewNodeDragged('n0', { x: 1, y: 2 }, null),
  endDrag,
  viewNodeDragged('n1', { x: 3, y: 4 }, null),
  endDrag,
];

it('pins a node when it is dropped after a drag', () => {
  const dragged = run(enter, viewNodeDragged('n0', { x: 1, y: 2 }, null));
  expect(dragged).toMatchObject({
    active: true,
    undoFloor: 2,
    positions: { n0: { x: 1, y: 2 } },
    pins: {},
    draggedNodeId: 'n0',
    autoFit: false,
  });
  expect(viewMode(dragged, endDrag)).toMatchObject({
    pins: { n0: true },
    draggedNodeId: null,
  });
  expect(run(enter, endDrag).pins).toEqual({});
});

it('unpins one node and all nodes', () => {
  expect(run(...pinned, unpinNode('n0')).pins).toEqual({ n1: true });
  expect(run(...pinned, unpinAllNodes()).pins).toEqual({});
});

it('sets positions and density', () => {
  const state = run(
    ...pinned,
    viewPositionsUpdated({ n0: { x: 5, y: 5 } }, false),
    setViewDensity(80)
  );
  expect(state).toMatchObject({
    positions: { n0: { x: 5, y: 5 } },
    moving: false,
    density: 80,
    autoFit: true,
  });
});

it('drops positions and pins of hidden nodes', () => {
  const state = run(...pinned, { type: 'SET_LAYERS', hiddenNodeIds: ['n0'] });
  expect(state.positions).toEqual({ n1: { x: 3, y: 4 } });
  expect(state.pins).toEqual({ n1: true });
});

it('records no position and no pin for a node hidden while it is dragged', () => {
  const hidden = run(
    enter,
    viewNodeDragged('n0', { x: 1, y: 2 }, null),
    { type: 'SET_LAYERS', hiddenNodeIds: ['n0'] },
    viewNodeDragged('n0', { x: 9, y: 9 }, null),
    endDrag
  );
  expect(hidden.positions).toEqual({});
  expect(hidden.pins).toEqual({});
  expect(hidden.draggedNodeId).toBeNull();

  const shownAgain = [
    { type: 'SET_LAYERS', hiddenNodeIds: [] },
    viewNodeDragged('n0', { x: 9, y: 9 }, null),
    endDrag,
  ].reduce(viewMode, hidden);
  expect(shownAgain.pins).toEqual({ n0: true });
});

it.each([
  'LEAVE_VIEW_MODE',
  'NEW_LOCAL_STORAGE_DIAGRAM',
  'GET_FILE_FROM_LOCAL_STORAGE',
  'SAVE_AS_LOCAL_STORAGE_DIAGRAM',
  'GETTING_GRAPH_SUCCEEDED',
])('resets on %s', (type) => {
  expect(run(...pinned, { type })).toEqual(initial);
});

it('leaves view mode with one action', () => {
  const dispatch = vi.fn();
  leaveViewMode()(dispatch);
  expect(dispatch).toHaveBeenCalledWith({ type: 'LEAVE_VIEW_MODE' });
});
