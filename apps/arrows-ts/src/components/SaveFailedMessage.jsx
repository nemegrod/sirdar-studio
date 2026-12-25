import React from 'react';
import { connect } from 'react-redux';
import { Button, Message } from 'semantic-ui-react';
import { getPresentGraph } from '../selectors';
import { jsonText } from './ExportJsonPanel';

export const messageStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px 12px',
  margin: 0,
  padding: '6px 12px',
  pointerEvents: 'auto',
};

export const downloadPresentDiagram = () => (dispatch, getState) => {
  const state = getState();
  const url = URL.createObjectURL(
    new Blob([jsonText(getPresentGraph(state))], { type: 'application/json' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = state.diagramName + '.json';
  link.click();
  // Not at once, since a browser may start to read it only after the click
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

export const SaveFailedMessage = ({ onDownload }) => (
  <Message negative role="alert" data-own-keys style={messageStyle}>
    <span>
      The browser's storage is full, so your latest changes are not saved. You
      can export the diagram as JSON.
    </span>
    <Button
      size="tiny"
      style={{ margin: 0 }}
      content="Download JSON"
      onClick={onDownload}
    />
  </Message>
);

const mapDispatchToProps = (dispatch) => ({
  onDownload: () => dispatch(downloadPresentDiagram()),
});

export default connect(null, mapDispatchToProps)(SaveFailedMessage);
