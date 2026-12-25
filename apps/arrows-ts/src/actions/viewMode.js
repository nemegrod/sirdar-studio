import { getShownGraph } from '../selectors';
import { deactivateRing } from './dragToCreate';
import { closeQuickPick } from './quickPick';
import { deactivateEditing } from './selection';

export const enterViewMode = () => (dispatch, getState) => {
  const state = getState();
  if (state.viewMode.active || getShownGraph(state).nodes.length === 0) {
    return;
  }
  dispatch(deactivateEditing());
  dispatch(closeQuickPick());
  dispatch(deactivateRing());

  const { past, future } = getState().graph;
  dispatch({
    type: 'ENTER_VIEW_MODE',
    undoFloor: past.length,
    futureAtEntry: future,
  });
};

export const leaveViewMode = () => (dispatch) => {
  dispatch({ type: 'LEAVE_VIEW_MODE' });
};

export const keepLayout = () => (dispatch, getState) => {
  const state = getState();
  const { positions } = state.viewMode;
  dispatch({
    category: 'GRAPH',
    type: 'KEEP_LAYOUT',
    nodePositions: getShownGraph(state)
      .nodes.filter((node) => positions[node.id])
      .map((node) => ({ nodeId: node.id, position: positions[node.id] })),
  });
  dispatch(leaveViewMode());
};

export const viewPositionsUpdated = (positions, moving) => ({
  type: 'VIEW_POSITIONS_UPDATED',
  positions,
  moving,
});

export const viewNodeDragged = (nodeId, position, newMousePosition) => ({
  type: 'VIEW_NODE_DRAGGED',
  nodeId,
  position,
  newMousePosition,
});

export const unpinNode = (nodeId) => ({
  type: 'VIEW_NODE_UNPINNED',
  nodeId,
});

export const unpinAllNodes = () => ({
  type: 'VIEW_ALL_UNPINNED',
});

export const setViewDensity = (density) => ({
  type: 'VIEW_DENSITY_SET',
  density,
});

export const hoverPin = (nodeId) => ({
  type: 'VIEW_PIN_HOVERED',
  nodeId,
});
