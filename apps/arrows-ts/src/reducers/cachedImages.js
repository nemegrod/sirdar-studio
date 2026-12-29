export default function cachedImages(state = {}, action) {
  if (action.type === 'IMAGE_EVENT') {
    return {
      ...state,
      [action.imageUrl]: action.cachedImage
    }
  }

  // A new object makes every node and arrow to be built anew (LLD 5.15)
  if (action.type === 'FONTS_LOADED') {
    return {...state}
  }

  return state
}
