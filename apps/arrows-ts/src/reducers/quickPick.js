import { ActionTypes } from 'redux-undo';

export default function quickPick(state = null, action) {
  switch (action.type) {
    case 'OPEN_QUICK_PICK':
      return {
        relationshipIds: action.relationshipIds,
        newClass: action.newClass,
      };

    case 'CLOSE_QUICK_PICK':
    case ActionTypes.UNDO:
    case ActionTypes.REDO:
    case 'DELETE_NODES_AND_RELATIONSHIPS':
    case 'SET_LAYERS':
    case 'ENTER_VIEW_MODE':
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'SAVE_AS_LOCAL_STORAGE_DIAGRAM':
    case 'GETTING_GRAPH_SUCCEEDED':
      return null;

    default:
      return state;
  }
}
