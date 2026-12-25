// Whether the user has placed the view. While they have, the app does not move
// or zoom it by itself.
export default function viewPlacement(state = { byUser: false }, action) {
  switch (action.type) {
    case 'VIEWPORT_TAKEN_OVER':
      return { byUser: true };

    case 'FIT_VIEW':
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'GETTING_GRAPH_SUCCEEDED':
    case 'SAVE_AS_LOCAL_STORAGE_DIAGRAM':
      return { byUser: false };

    default:
      return state;
  }
}
