// The message after a deletion that took hidden content with it (UX-H4)
import React from 'react';
import { connect } from 'react-redux';
import { Button, Segment } from 'semantic-ui-react';
import { numberText } from '../model/rdf/turtleText';
import { messageStyle } from './SaveFailedMessage';

const messageText = (number) =>
  number === 1
    ? '1 hidden statement about the deleted nodes was deleted too. Undo brings both back.'
    : `${numberText(
        number
      )} hidden statements about the deleted nodes were deleted too. Undo brings both back.`;

// The status region is always there, so that a new message is read out
export const DeletionMessage = ({ number, onClose }) => (
  <div role="status">
    {number ? (
      <Segment data-own-keys style={messageStyle}>
        <span>{messageText(number)}</span>
        <Button
          size="tiny"
          icon="close"
          aria-label="Close message"
          title="Close message"
          style={{ margin: 0 }}
          onClick={onClose}
        />
      </Segment>
    ) : null}
  </div>
);

const mapStateToProps = (state) => ({
  number: state.hiddenContentNotice,
});

const mapDispatchToProps = (dispatch) => ({
  onClose: () => dispatch({ type: 'CLOSE_HIDDEN_CONTENT_NOTICE' }),
});

export default connect(mapStateToProps, mapDispatchToProps)(DeletionMessage);
