import { isRdf } from '../model/rdf/notation';
import { resolveArrows } from '../model/rdf/predicates';
import { getPresentGraph } from '../selectors';
import { setRelationshipType } from './graph';

export const openQuickPick = (relationshipIds, newClass) => ({
  type: 'OPEN_QUICK_PICK',
  relationshipIds,
  newClass,
});

export const closeQuickPick = () => ({
  type: 'CLOSE_QUICK_PICK',
});

// Opens the quick-pick for the arrows of a drawing gesture that need a choice.
// If they need both lists, only those of the same kind as the arrow of the
// dragged node get one.
export const openQuickPickAfterGesture =
  (relationshipIds, draggedNodeId, newClass) => (dispatch, getState) => {
    const graph = getPresentGraph(getState());
    if (!isRdf(graph)) {
      return;
    }
    const arrows = resolveArrows(graph).filter(
      ({ id, kind }) => relationshipIds.includes(id) && kind !== 'type'
    );
    const leading =
      arrows.find(({ from }) => from.id === draggedNodeId) || arrows[0];
    if (leading) {
      const others = arrows.filter(
        (arrow) => arrow !== leading && arrow.kind === leading.kind
      );
      const ids = [leading, ...others].map(({ id }) => id);
      dispatch(openQuickPick(ids, newClass));
    }
  };

export const chooseInQuickPick = (name) => (dispatch, getState) => {
  const { relationshipIds } = getState().quickPick;
  const selection = {
    entities: relationshipIds.map((id) => ({
      entityType: 'relationship',
      id,
    })),
  };
  dispatch(setRelationshipType(selection, name));
  dispatch(closeQuickPick());
};
