import { viewPositionsUpdated } from '../actions/viewMode';
import { createLiveLayout } from '../layout/liveLayout';
import { Point } from '../model/Point';
import { getStyledGraph, getVisualGraph } from '../selectors';

export const editOnlyActionTypes = new Set([
  'CREATE_NODE',
  'CREATE_NODES_AND_RELATIONSHIPS',
  'CONNECT_NODES',
  'DELETE_NODES_AND_RELATIONSHIPS',
  'DUPLICATE_NODES_AND_RELATIONSHIPS',
  'MERGE_NODES',
  'INLINE_RELATIONSHIPS',
  'REVERSE_RELATIONSHIPS',
  'IMPORT_NODES_AND_RELATIONSHIPS',
  'IMPORT_TURTLE',
  'REMOVE_HIDDEN_CONTENT',
  'MOVE_NODES',
  'MOVE_NODES_END_DRAG',
  'ADD_TYPES',
  'REMOVE_TYPES',
  'ACTIVATE_EDITING',
  'ACTIVATE_RING',
  'SHOW_IMPORT_DIALOG',
  'OPEN_QUICK_PICK',
]);

const layoutInput = (state) => {
  const { nodes, relationships } = getStyledGraph(state);
  const visualNodes = getVisualGraph(state).nodes;
  return {
    nodes: nodes.map(({ id, position }) => ({
      id,
      x: position.x,
      y: position.y,
      radius: visualNodes[id].radius,
    })),
    links: relationships.map(({ fromId, toId }) => ({
      source: fromId,
      target: toId,
    })),
  };
};

// The drawn positions do not count, since they are only a starting point
const layoutKey = ({ nodes, links }) =>
  JSON.stringify([nodes.map(({ id, radius }) => [id, radius]), links]);

export const viewModeMiddleware = (store) => {
  const layout = createLiveLayout({
    onUpdate: (positions, moving) =>
      store.dispatch(
        viewPositionsUpdated(
          Object.fromEntries(
            Object.entries(positions).map(([id, { x, y }]) => [
              id,
              new Point(x, y),
            ])
          ),
          moving
        )
      ),
    requestFrame: (callback) => window.requestAnimationFrame(callback),
    cancelFrame: (frame) => window.cancelAnimationFrame(frame),
    now: () => performance.now(),
  });
  // What the running layout was given last, or null when it does not run
  let given = null;

  const followGraph = (state) => {
    const { styledGraph, cachedImages } = given;
    if (
      styledGraph === getStyledGraph(state) &&
      cachedImages === state.cachedImages
    ) {
      return;
    }
    const input = layoutInput(state);
    const key = layoutKey(input);
    if (key !== given.key) {
      layout.update(input);
    }
    given = remember(state, key);
  };

  const remember = (state, key) => ({
    styledGraph: getStyledGraph(state),
    cachedImages: state.cachedImages,
    key,
  });

  const passOnGesture = (action, before) => {
    switch (action.type) {
      case 'VIEW_NODE_DRAGGED':
        layout.drag(action.nodeId, action.position);
        break;

      case 'END_DRAG':
        if (before.draggedNodeId !== null) {
          layout.release(before.draggedNodeId);
        }
        break;

      case 'VIEW_NODE_UNPINNED':
        layout.unpin(action.nodeId);
        break;

      case 'VIEW_ALL_UNPINNED':
        layout.unpinAll();
        break;

      case 'VIEW_DENSITY_SET':
        layout.setDensity(action.density);
        break;
    }
  };

  return (next) => (action) => {
    const { viewMode: before } = store.getState();
    if (before.active && editOnlyActionTypes.has(action.type)) {
      return;
    }

    const result = next(action);
    const state = store.getState();

    // The other middlewares dispatch from within next, so the layout may be
    // started or stopped already
    if (state.viewMode.active && given === null) {
      const input = layoutInput(state);
      layout.start({ ...input, density: state.viewMode.density });
      given = remember(state, layoutKey(input));
    } else if (!state.viewMode.active && given !== null) {
      layout.stop();
      given = null;
    } else if (given !== null) {
      followGraph(state);
      passOnGesture(action, before);
    }
    return result;
  };
};
