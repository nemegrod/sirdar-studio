import { calculateViewportTranslation } from '../middlewares/viewportMiddleware';
import { computeCanvasSize } from '../model/applicationLayout';
import { Point } from '../model/Point';
import { isRdf } from '../model/rdf/notation';
import { isEmptyDiagram } from '../model/rdf/nodeNames';
import { getPresentGraph, getVisualGraph } from '../selectors';
import { getSmallestScale, isAtSmallestScale } from '../selectors/zoom';
import { adjustViewport } from './viewTransformation';

const stepFactor = 1.1;

/** From now on the app leaves the view where the user puts it */
export const takeOverViewport = () => (dispatch, getState) => {
  const state = getState();
  const graph = getPresentGraph(state);
  // With nothing drawn there is no view to keep, and the first node must be seen.
  // The untouched individual of a new RDF diagram counts as nothing.
  if (
    !state.viewPlacement.byUser &&
    getVisualGraph(state).boundingBox() &&
    !(isRdf(graph) && isEmptyDiagram(graph))
  ) {
    dispatch({ type: 'VIEWPORT_TAKEN_OVER' });
  }
};

const middleOfCanvas = (state) => {
  const { width, height } = computeCanvasSize(state.applicationLayout);
  return new Point(width / 2, height / 2);
};

/** Zooms around the point on the canvas, or around its middle */
export const zoomByFactor = (factor, canvasPoint) => (dispatch, getState) => {
  const state = getState();
  const { viewTransformation } = state;
  if (factor === 1 || (factor < 1 && isAtSmallestScale(state))) {
    return;
  }

  const requested = viewTransformation.scale * factor;
  const scale =
    factor < 1 ? Math.max(requested, getSmallestScale(state)) : requested;
  const fixedPoint = canvasPoint || middleOfCanvas(state);
  const offset = fixedPoint.vectorFrom(
    viewTransformation.inverse(fixedPoint).scale(scale)
  );
  dispatch(takeOverViewport());
  dispatch(adjustViewport(scale, offset.dx, offset.dy));
};

export const zoomBySteps = (steps, canvasPoint) =>
  zoomByFactor(stepFactor ** steps, canvasPoint);

export const panBy = (vector) => (dispatch) => {
  dispatch(takeOverViewport());
  dispatch({ type: 'SCROLL', vector });
};

export const fitView = () => (dispatch, getState) => {
  dispatch({ type: 'FIT_VIEW' });
  const state = getState();
  const { scale = 1, translateVector = state.viewTransformation.offset } =
    calculateViewportTranslation(
      getVisualGraph(state),
      computeCanvasSize(state.applicationLayout)
    );
  dispatch(adjustViewport(scale, translateVector.dx, translateVector.dy));
};
