// The hidden content of the diagram, or of one node when `nodeId` is given
// (UX-H1, UX-H2). Without hidden content there is no section.
import React from 'react';
import { connect } from 'react-redux';
import { Button, Divider, Form } from 'semantic-ui-react';
import { showHiddenContent } from '../actions/applicationDialogs';
import { removeHiddenContent } from '../actions/graph';
import { hiddenAbout } from '../model/rdf/hidden';
import { ONTOLOGY } from '../model/rdf/layers';
import { numberText } from '../model/rdf/turtleText';
import { EditOnlyButton } from './EditOnlyButton';

const lineText = (number, about) =>
  number === 1
    ? `1 imported statement${about} is not shown in the drawing. It is kept and exported.`
    : `${numberText(
        number
      )} imported statements${about} are not shown in the drawing. They are kept and exported.`;

// ' about this class' or ' about this individual' for one node
const aboutText = (diagram, nodeId) => {
  if (nodeId === null) {
    return '';
  }
  const node = diagram.nodes.find(({ id }) => id === nodeId);
  return ` about this ${node.layer === ONTOLOGY ? 'class' : 'individual'}`;
};

export const HiddenContentSection = ({
  diagram,
  nodeId,
  viewModeActive,
  onRead,
  onRemove,
}) => {
  const number = hiddenAbout(diagram, nodeId).length;
  if (number === 0) {
    return null;
  }
  return (
    <div data-own-keys>
      <Divider horizontal clearing style={{ paddingTop: 50 }}>
        Hidden content
      </Divider>
      <Form.Field>
        <p>{lineText(number, aboutText(diagram, nodeId))}</p>
        <Button
          type="button"
          size="small"
          content="Read"
          aria-label="Read hidden content"
          onClick={() => onRead(nodeId)}
        />
        <EditOnlyButton
          viewModeActive={viewModeActive}
          type="button"
          size="small"
          content="Remove"
          aria-label="Remove hidden content"
          onClick={(event) => {
            // The button goes away, and the focus goes to the canvas
            event.currentTarget.blur();
            onRemove(nodeId);
          }}
        />
      </Form.Field>
    </div>
  );
};

const mapDispatchToProps = (dispatch) => ({
  onRead: (nodeId) => dispatch(showHiddenContent(nodeId)),
  onRemove: (nodeId) => dispatch(removeHiddenContent(nodeId)),
});

export default connect(null, mapDispatchToProps)(HiddenContentSection);
