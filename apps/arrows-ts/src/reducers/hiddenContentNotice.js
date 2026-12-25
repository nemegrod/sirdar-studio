import { ActionTypes } from 'redux-undo';

// The number of hidden statements that the latest change deleted together with
// nodes, while the message about it shows (LLD 5.10), otherwise null
export default function hiddenContentNotice(state = null, action) {
  if (action.category === 'GRAPH') {
    return action.deletedHiddenStatements ?? null;
  }
  switch (action.type) {
    case ActionTypes.UNDO:
    case ActionTypes.REDO:
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'GETTING_GRAPH_SUCCEEDED':
    case 'SAVE_AS_LOCAL_STORAGE_DIAGRAM':
    case 'CLOSE_HIDDEN_CONTENT_NOTICE':
      return null;
    default:
      return state;
  }
}
