import { createSelector } from 'reselect';
import { calculateViewportTranslation } from '../middlewares/viewportMiddleware';
import { computeCanvasSize } from '../model/applicationLayout';
import { getVisualGraph } from './index';

// An empty drawing has no size to fit, so its smallest scale is 1
export const getSmallestScale = createSelector(
  [getVisualGraph, (state) => state.applicationLayout],
  (visualGraph, applicationLayout) => {
    const { scale = 1 } = calculateViewportTranslation(
      visualGraph,
      computeCanvasSize(applicationLayout)
    );
    return Math.min(1, scale);
  }
);

const roundingMargin = 1.000001;

export const isAtSmallestScale = (state) =>
  state.viewTransformation.scale <= getSmallestScale(state) * roundingMargin;
