import React from 'react';
import { connect } from 'react-redux';
import { Button, Modal } from 'semantic-ui-react';
import { hideUnsavedChangesDialog } from '../actions/applicationDialogs';
import { performOpen } from '../actions/storage';
import { downloadPresentDiagram } from './SaveFailedMessage';

const button = { margin: 0 };

export const UnsavedChangesDialog = ({
  target,
  onCancel,
  onDownload,
  onContinue,
}) =>
  target ? (
    <Modal size="mini" open onClose={onCancel} data-own-keys>
      <Modal.Header>Changes not saved</Modal.Header>
      <Modal.Content>
        <p>
          The browser's storage is full, so your latest changes to this diagram
          are not saved. They are lost if you open or create another diagram.
        </p>
      </Modal.Content>
      <Modal.Actions
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          gap: 8,
        }}
      >
        <Button autoFocus style={button} onClick={onCancel} content="Cancel" />
        <Button style={button} onClick={onDownload} content="Download JSON" />
        <Button
          style={button}
          onClick={() => onContinue(target)}
          content="Continue without saving"
        />
      </Modal.Actions>
    </Modal>
  ) : null;

const mapStateToProps = (state) => ({
  target: state.applicationDialogs.unsavedChanges,
});

const mapDispatchToProps = (dispatch) => ({
  onCancel: () => dispatch(hideUnsavedChangesDialog()),
  onDownload: () => dispatch(downloadPresentDiagram()),
  onContinue: (target) => {
    try {
      dispatch(performOpen(target));
    } finally {
      // Last, so that the header sees that leaving view mode and closing the
      // dialog belong together, and does not take the focus
      dispatch(hideUnsavedChangesDialog());
    }
  },
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(UnsavedChangesDialog);
