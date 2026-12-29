import { forgetRdfsRows } from '../model/rdf/classTable';
import { getPresentGraph } from '../selectors';

// Text measured before its font had loaded is measured again (DES-060). Nothing
// in the diagram changes, so there is no undo step and no saving.
export const fontsLoaded = () => (dispatch, getState) => {
  forgetRdfsRows();
  if (getPresentGraph(getState()).rdf?.classTables) {
    dispatch({ type: 'FONTS_LOADED' });
  }
};
