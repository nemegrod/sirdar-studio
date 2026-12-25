import React from 'react';
import { connect } from 'react-redux';
import { Button, Message } from 'semantic-ui-react';
import { closeOpenFailedMessage } from '../actions/storage';
import { messageStyle } from './SaveFailedMessage';

export const OpenFailedMessage = ({ onClose }) => (
  <Message negative role="alert" data-own-keys style={messageStyle}>
    <span>
      The diagram could not be opened, because it does not fit in the browser's
      storage.
    </span>
    <Button
      size="tiny"
      icon="close"
      aria-label="Close message"
      title="Close message"
      style={{ margin: 0 }}
      onClick={onClose}
    />
  </Message>
);

const mapDispatchToProps = (dispatch) => ({
  onClose: () => dispatch(closeOpenFailedMessage()),
});

export default connect(null, mapDispatchToProps)(OpenFailedMessage);
