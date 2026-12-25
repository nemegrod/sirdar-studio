import React, { Component } from 'react';
import { connect } from 'react-redux';
import { Button, Modal } from 'semantic-ui-react';
import { hideAboutDialog } from '../actions/applicationDialogs';
import licenseText from '../../../../LICENSE?raw';

class AboutModal extends Component {
  render() {
    return (
      <Modal
        size="small"
        open={this.props.showModal}
        onClose={this.props.onCancel}
      >
        <Modal.Header>About Sirdar Studio</Modal.Header>
        <Modal.Content scrolling>
          <p>
            Draw and explore RDF and property graphs in the browser. Import
            Turtle to see your RDF as a graph, and export to Turtle, JSON, PNG
            or SVG.
          </p>
          <p>Your diagrams are saved in this browser only.</p>
          <p>
            Sirdar Studio is based on arrows.app from Neo4j Labs and has been
            modified. arrows.app is Copyright 2017-2023 by Neo4j, Inc. Sirdar
            Studio is not affiliated with or endorsed by Neo4j.
          </p>
          <p>
            Sirdar Studio is maintained by{' '}
            <a
              href="https://www.linkedin.com/in/niklasemegard/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Niklas Emegård
            </a>
            . Comments and issues are welcome on{' '}
            <a
              href="https://github.com/nemegrod/sirdar-studio/"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
            . Issues are public, so do not include confidential diagrams.
          </p>
          <p>
            Licensed under the Apache License, Version 2.0 (Apache-2.0). The
            full text is below.
          </p>
          <pre
            tabIndex={0}
            style={{
              whiteSpace: 'pre-wrap',
              maxHeight: 300,
              overflowY: 'auto',
            }}
          >
            {licenseText}
          </pre>
        </Modal.Content>
        <Modal.Actions>
          <Button onClick={this.props.onCancel} content="Done" />
        </Modal.Actions>
      </Modal>
    );
  }
}

const mapStateToProps = (state) => {
  return {
    showModal: state.applicationDialogs.showAboutDialog,
  };
};

const mapDispatchToProps = (dispatch) => {
  return {
    onCancel: () => {
      dispatch(hideAboutDialog());
    },
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(AboutModal);
