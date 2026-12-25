export const getUndoRedoAvailability = (state) => {
  const { past, future } = state.graph;
  const { viewMode } = state;
  if (viewMode?.active) {
    return {
      canUndo: past.length > viewMode.undoFloor,
      canRedo: future.length > 0 && future !== viewMode.futureAtEntry,
    };
  }
  return { canUndo: past.length > 0, canRedo: future.length > 0 };
};
