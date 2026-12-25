import { connect } from 'react-redux';
import { chooseInQuickPick, closeQuickPick } from '../actions/quickPick';
import { QuickPick } from '../components/QuickPick';
import { computeCanvasSize } from '../model/applicationLayout';
import { resolveArrows } from '../model/rdf/predicates';
import { getPresentGraph, getVisualGraph } from '../selectors';

// The middle of the arrow and the top and bottom of its text, on the canvas
const anchorOf = (visualRelationship, { scale, offset }) => {
  const { top, bottom } = visualRelationship.boundingBox();
  return {
    x: visualRelationship.arrow.midPoint().x * scale + offset.dx,
    top: top * scale + offset.dy,
    bottom: bottom * scale + offset.dy,
  };
};

const mapStateToProps = (state) => {
  if (!state.quickPick) {
    return { arrow: null };
  }
  const { relationshipIds, newClass } = state.quickPick;
  const diagram = getPresentGraph(state);
  const isFirst = ({ id }) => id === relationshipIds[0];
  const arrow = resolveArrows(diagram).find(isFirst);
  const visualRelationship = getVisualGraph(state)
    .relationshipBundles.flatMap((bundle) => bundle.routedRelationships)
    .find(isFirst);
  if (!arrow || !visualRelationship) {
    return { arrow: null };
  }
  return {
    arrow,
    anchor: anchorOf(visualRelationship, state.viewTransformation),
    canvasSize: computeCanvasSize(state.applicationLayout),
    diagram,
    relationshipIds,
    newClass,
  };
};

const mapDispatchToProps = (dispatch) => ({
  onChoose: (name) => dispatch(chooseInQuickPick(name)),
  onCancel: () => dispatch(closeQuickPick()),
});

export default connect(mapStateToProps, mapDispatchToProps)(QuickPick);
