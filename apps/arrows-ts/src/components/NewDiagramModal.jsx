import React, { Component } from 'react';
import { connect } from 'react-redux';
import { Button, Modal } from 'semantic-ui-react';
import { hideNewDiagramDialog } from '../actions/applicationDialogs';
import { newLocalStorageDiagram } from '../actions/storage';
import { LPG, RDF } from '../model/rdf/notation';

const choices = [
  { notation: LPG, label: 'LPG – labelled property graph' },
  { notation: RDF, label: 'RDF – ontology and assets' },
];

const choiceStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '4px 0',
  cursor: 'pointer',
};

export class NewDiagramDialog extends Component {
  state = { notation: RDF };

  create = () => this.props.onCreate(this.state.notation);

  // A radio button does not act on Enter by itself
  onKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.create();
    }
  };

  render() {
    return (
      <Modal size="mini" open onClose={this.props.onCancel} data-own-keys>
        <Modal.Header id="new-diagram-title">New diagram</Modal.Header>
        <Modal.Content>
          <div role="radiogroup" aria-labelledby="new-diagram-title">
            {choices.map(({ notation, label }) => (
              <label key={notation} style={choiceStyle}>
                <input
                  type="radio"
                  name="notation"
                  value={notation}
                  checked={this.state.notation === notation}
                  autoFocus={notation === RDF}
                  onChange={() => this.setState({ notation })}
                  onKeyDown={this.onKeyDown}
                />
                {label}
              </label>
            ))}
          </div>
          <p style={{ marginTop: 12 }}>The notation cannot be changed later.</p>
        </Modal.Content>
        <Modal.Actions>
          <Button onClick={this.props.onCancel} content="Cancel" />
          <Button primary onClick={this.create} content="Create" />
        </Modal.Actions>
      </Modal>
    );
  }
}

const NewDiagramModal = ({ open, ...props }) =>
  open ? <NewDiagramDialog {...props} /> : null;

const mapStateToProps = (state) => ({
  open: state.applicationDialogs.showNewDiagramDialog,
});

const mapDispatchToProps = (dispatch) => ({
  onCancel: () => dispatch(hideNewDiagramDialog()),
  onCreate: (notation) => {
    dispatch(hideNewDiagramDialog());
    dispatch(newLocalStorageDiagram(notation));
  },
});

export default connect(mapStateToProps, mapDispatchToProps)(NewDiagramModal);
