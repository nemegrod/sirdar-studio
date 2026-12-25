import React, {Component} from 'react';
import {connect} from "react-redux"
import {Button, Modal, Header, Divider, Card} from 'semantic-ui-react'
import {hideHelpDialog} from "../actions/applicationDialogs";
import {rememberHelpDismissed} from "../actions/localStorage";
import {DUPLICATE_SELECTION, REDO, SELECT_ALL, UNDO, getKeybindingString, isMac} from "../interactions/Keybindings";

class HelpModal extends Component {

  onCancel = () => {
    this.props.onCancel()
  }

  render() {
    const keyBindings = [
      {key: getKeybindingString(SELECT_ALL), description: 'Select All'},
      {key: 'Backspace or Delete', description: 'Delete'},
      {key: 'Enter', description: 'Edit node/relationship'},
      {key: 'Escape', description: 'Stop editing'},
      {key: getKeybindingString(DUPLICATE_SELECTION), description: 'Duplicate'},
      {key: getKeybindingString(UNDO), description: 'Undo'},
      {key: getKeybindingString(REDO), description: 'Redo'},
    ].map(binding => (
      <Card key={binding.key}>
        <Card.Content>
          <Card.Header>{binding.key}</Card.Header>
          <Card.Meta>{binding.description}</Card.Meta>
        </Card.Content>
      </Card>
    ))
    return (
      <Modal
        size="small"
        open={this.props.showModal}
        onClose={this.onCancel}
      >
        <Modal.Header>Help</Modal.Header>
        <Modal.Content scrolling>
          <Header size='small'>Getting started</Header>
          <ul>
            <li>Drag from the edge of a node to an empty area to create a connected node.</li>
            <li>Drag from the edge of a node to another node to connect them.</li>
            <li>Double-click a node or a relationship to edit its text.</li>
            <li>Click an empty area, then Add Node in the panel on the right, to add a separate node. In an RDF diagram the button is Add individual or Add class.</li>
          </ul>
          <Header size='small'>Move around</Header>
          <ul>
            <li>Turn the wheel, or scroll with two fingers, to pan.</li>
            <li>Hold Ctrl and turn the wheel, or pinch, to zoom.</li>
            <li>Drag with the right mouse button to pan, from anywhere on the canvas.</li>
          </ul>
          <Header size='small'>Select and arrange</Header>
          <ul>
            <li>Click a node or a relationship to select it. {isMac ? 'Cmd' : 'Ctrl'}+click adds it to the selection or removes it.</li>
            <li>Drag across an empty area to select everything inside.</li>
            <li>Drag a node to move it. All selected nodes move together.</li>
            <li>Drag the handles around several selected nodes to scale or rotate them.</li>
          </ul>
          <Header size='small'>In view mode</Header>
          <ul>
            <li>Drag a node to pin it where you drop it. Click its pin to release it.</li>
          </ul>
          <Divider />
          <Header size='small'>Keyboard shortcuts</Header>
          <Card.Group itemsPerRow={4}>
            {keyBindings}
          </Card.Group>
        </Modal.Content>
        <Modal.Actions>
          <Button
            onClick={this.onCancel}
            content="Done"
          />
        </Modal.Actions>
      </Modal>
    )
  }
}

const mapStateToProps = state => {
  return {
    showModal: state.applicationDialogs.showHelpDialog
  }
}

const mapDispatchToProps = (dispatch) => {
  return {
    onCancel: () => {
      rememberHelpDismissed()
      dispatch(hideHelpDialog())
    }
  }
}

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(HelpModal)