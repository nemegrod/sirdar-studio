const initialState = {
  active: false,
  positions: {},
  pins: {},
  draggedNodeId: null,
  hiddenNodeIds: [],
  hoveredPin: null,
  density: 50,
  autoFit: true,
  moving: false,
  undoFloor: 0,
  futureAtEntry: null,
};

const omitKeys = (object, keys) =>
  Object.fromEntries(
    Object.entries(object).filter(([key]) => !keys.includes(key))
  );

export default function viewMode(state = initialState, action) {
  switch (action.type) {
    case 'ENTER_VIEW_MODE':
      return {
        ...initialState,
        active: true,
        moving: true,
        undoFloor: action.undoFloor,
        futureAtEntry: action.futureAtEntry,
      };

    case 'LEAVE_VIEW_MODE':
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'SAVE_AS_LOCAL_STORAGE_DIAGRAM':
    case 'GETTING_GRAPH_SUCCEEDED':
      return initialState;
  }

  if (!state.active) {
    return state;
  }

  switch (action.type) {
    case 'VIEW_POSITIONS_UPDATED':
      return { ...state, positions: action.positions, moving: action.moving };

    case 'VIEW_NODE_DRAGGED':
      // Its layer can be hidden while the mouse still holds it
      if (state.hiddenNodeIds.includes(action.nodeId)) {
        return state;
      }
      return {
        ...state,
        positions: { ...state.positions, [action.nodeId]: action.position },
        draggedNodeId: action.nodeId,
        autoFit: false,
      };

    case 'END_DRAG':
      return state.draggedNodeId === null
        ? state
        : {
            ...state,
            pins: { ...state.pins, [state.draggedNodeId]: true },
            draggedNodeId: null,
          };

    case 'VIEW_NODE_UNPINNED':
      return { ...state, pins: omitKeys(state.pins, [action.nodeId]) };

    case 'VIEW_ALL_UNPINNED':
      return { ...state, pins: {} };

    case 'VIEW_DENSITY_SET':
      return { ...state, density: action.density, autoFit: true };

    case 'FIT_VIEW':
      return { ...state, autoFit: true };

    case 'VIEW_PIN_HOVERED':
      return { ...state, hoveredPin: action.nodeId };

    case 'SET_LAYERS': {
      const unlessHidden = (nodeId) =>
        action.hiddenNodeIds.includes(nodeId) ? null : nodeId;
      return {
        ...state,
        hiddenNodeIds: action.hiddenNodeIds,
        positions: omitKeys(state.positions, action.hiddenNodeIds),
        pins: omitKeys(state.pins, action.hiddenNodeIds),
        draggedNodeId: unlessHidden(state.draggedNodeId),
        hoveredPin: unlessHidden(state.hoveredPin),
      };
    }

    default:
      return state;
  }
}
