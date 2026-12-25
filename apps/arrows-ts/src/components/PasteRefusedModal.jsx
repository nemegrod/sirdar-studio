import React from 'react';
import { connect } from 'react-redux';
import { Button, Modal } from 'semantic-ui-react';
import { hidePasteRefusedDialog } from '../actions/applicationDialogs';

export const PasteRefusedDialog = ({ text, onClose }) =>
  text ? (
    <Modal size="mini" open onClose={onClose} data-own-keys>
      <Modal.Header>Unable to paste</Modal.Header>
      <Modal.Content>
        <p role="alert">{text}</p>
      </Modal.Content>
      <Modal.Actions>
        <Button autoFocus onClick={onClose} content="OK" />
      </Modal.Actions>
    </Modal>
  ) : null;

const mapStateToProps = (state) => ({
  text: state.applicationDialogs.pasteRefusedText,
});

const mapDispatchToProps = (dispatch) => ({
  onClose: () => dispatch(hidePasteRefusedDialog()),
});

export default connect(mapStateToProps, mapDispatchToProps)(PasteRefusedDialog);
