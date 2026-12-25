import { ActionCreators as UndoActionCreators } from 'redux-undo'
import {showUnsavedChangesDialog} from "./applicationDialogs";

// The only way to open or create a diagram. It asks first while the latest changes are not saved.
export const openAnother = (target) => (dispatch, getState) => {
  const { applicationDialogs, storage } = getState()
  if (applicationDialogs.unsavedChanges) return

  if (storage.saveFailed) {
    if (storage.status === 'PICKING_FROM_LOCAL_STORAGE') {
      dispatch(pickDiagramCancel())
    }
    dispatch(showUnsavedChangesDialog(target))
  } else {
    dispatch(performOpen(target))
  }
}

export const performOpen = (target) => (dispatch) => {
  switch (target.open) {
    case 'new':
      dispatch({
        type: 'NEW_LOCAL_STORAGE_DIAGRAM',
        notation: target.notation
      })
      dispatch(UndoActionCreators.clearHistory())
      break

    case 'stored':
      dispatch({
        type: 'GET_FILE_FROM_LOCAL_STORAGE',
        fileId: target.fileId
      })
      break
  }
}

export const newLocalStorageDiagram = (notation) => openAnother({open: 'new', notation})

export const saveAsNewDiagram = (newDiagramName) => (dispatch, getState) => {
  const state = getState()
  switch (state.storage.mode) {
    case 'LOCAL_STORAGE':
      dispatch({
        type: 'SAVE_AS_LOCAL_STORAGE_DIAGRAM',
        diagramName: newDiagramName
      })
      break
  }
}

export function openRecentFile(entry) {
  switch (entry.mode) {
    case 'LOCAL_STORAGE':
      return getFileFromLocalStorage(entry.fileId)

    default:
      return {}
  }
}

export function getFileFromLocalStorage(fileId) {
  return openAnother({open: 'stored', fileId})
}

export const closeOpenFailedMessage = () => ({
  type: 'CLOSE_OPEN_FAILED_MESSAGE'
})

export function postedFileToLocalStorage() {
  return {
    type: 'POSTED_FILE_TO_LOCAL_STORAGE'
  }
}

export const pickDiagram = (mode) => ({
  type: 'PICK_DIAGRAM',
  mode
})

export const pickDiagramCancel = () => ({
  type: 'PICK_DIAGRAM_CANCEL'
})

export function gettingGraph() {
  return {
    type: 'GETTING_GRAPH'
  }
}

export function gettingGraphSucceeded(storedGraph) {
  return function (dispatch) {
    dispatch({
    category: 'GRAPH',
      type: 'GETTING_GRAPH_SUCCEEDED',
      storedGraph
    })
    dispatch(UndoActionCreators.clearHistory())
  }
}

export function puttingGraph() {
  return {
    type: 'PUTTING_GRAPH'
  }
}

export function puttingGraphFailed() {
  return {
    type: 'PUTTING_GRAPH_FAILED'
  }
}

export function puttingGraphSucceeded() {
  return {
    type: 'PUTTING_GRAPH_SUCCEEDED'
  }
}