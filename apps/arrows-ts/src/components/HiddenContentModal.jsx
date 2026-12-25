// Hidden content as Turtle, to read (UX-H3). What it says comes from a file, so
// it is only ever the value of a text area.
import React, { useCallback, useMemo, useState } from 'react';
import { connect } from 'react-redux';
import { Button, Form, Message, Modal } from 'semantic-ui-react';
import { hideHiddenContent } from '../actions/applicationDialogs';
import { hiddenAsTurtle } from '../model/rdf/hidden';
import { nodeItem } from '../model/rdf/nodeNames';
import { itemText } from '../model/rdf/warnings';
import { getPresentGraph } from '../selectors';

const titleText = (graph, nodeId) => {
  if (nodeId === null) {
    return 'Hidden content';
  }
  const node = graph.nodes.find(({ id }) => id === nodeId);
  return node
    ? `Hidden content of ${itemText(nodeItem(node, graph.rdf))}`
    : 'Hidden content';
};

export const HiddenContentDialog = ({ graph, nodeId, onClose }) => {
  // The button that had the focus gets it back
  const [opener] = useState(() => document.activeElement);
  const text = useMemo(() => {
    try {
      return hiddenAsTurtle(graph, nodeId);
    } catch (error) {
      console.error(error);
      return null;
    }
  }, [graph, nodeId]);

  // At the start of the text, not at its end
  const focusStart = useCallback((textArea) => {
    if (textArea) {
      textArea.setSelectionRange(0, 0);
      textArea.focus();
    }
  }, []);

  const close = () => {
    onClose();
    opener?.focus();
  };

  return (
    <Modal size="large" centered={false} open onClose={close} data-own-keys>
      <Modal.Header>{titleText(graph, nodeId)}</Modal.Header>
      <Modal.Content>
        {text === null ? (
          <Message negative>The Turtle text could not be created.</Message>
        ) : (
          <Form>
            {/* Without wrapping, a long text is laid out much faster */}
            <textarea
              ref={focusStart}
              readOnly
              wrap="off"
              aria-label="Hidden content"
              style={{
                height: 400,
                maxHeight: '60vh',
                fontFamily: 'monospace',
              }}
              value={text}
            />
          </Form>
        )}
      </Modal.Content>
      <Modal.Actions>
        <Button onClick={close} content="Close" />
      </Modal.Actions>
    </Modal>
  );
};

const HiddenContentModal = ({ hiddenContent, graph, onClose }) =>
  hiddenContent ? (
    <HiddenContentDialog
      graph={graph}
      nodeId={hiddenContent.nodeId}
      onClose={onClose}
    />
  ) : null;

const mapStateToProps = (state) => ({
  hiddenContent: state.applicationDialogs.hiddenContent,
  graph: getPresentGraph(state),
});

const mapDispatchToProps = (dispatch) => ({
  onClose: () => dispatch(hideHiddenContent()),
});

export default connect(mapStateToProps, mapDispatchToProps)(HiddenContentModal);
