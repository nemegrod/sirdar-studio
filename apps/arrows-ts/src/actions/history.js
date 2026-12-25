import { ActionCreators as UndoActionCreators } from 'redux-undo';
import { getUndoRedoAvailability } from '../selectors/history';

export const undo = () => (dispatch, getState) => {
  if (getUndoRedoAvailability(getState()).canUndo) {
    dispatch(UndoActionCreators.undo());
  }
};

export const redo = () => (dispatch, getState) => {
  if (getUndoRedoAvailability(getState()).canRedo) {
    dispatch(UndoActionCreators.redo());
  }
};
