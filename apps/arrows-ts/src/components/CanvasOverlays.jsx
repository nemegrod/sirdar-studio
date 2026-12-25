import React, { Component } from 'react';
import ViewToolbarContainer from '../containers/ViewToolbarContainer';
import LayerPanelContainer from '../containers/LayerPanelContainer';
import QuickPickContainer from '../containers/QuickPickContainer';
import ZoomControlsContainer from '../containers/ZoomControlsContainer';
import SaveFailedMessage from './SaveFailedMessage';
import OpenFailedMessage from './OpenFailedMessage';
import DeletionMessage from './DeletionMessage';
import { layerNames } from './LayerPanel';

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

const topColumn = {
  position: 'absolute',
  top: 12,
  left: 12,
  right: 12,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 12,
  pointerEvents: 'none',
};

export default class CanvasOverlays extends Component {
  state = { message: '', count: 0 };

  // The count makes a message new each time, so that it is read again when the
  // same one comes twice in a row
  announce = (message) =>
    this.setState(({ count }) => ({ message, count: count + 1 }));

  componentDidUpdate(prevProps) {
    const { viewModeActive, rdfLayers } = this.props;
    if (prevProps.viewModeActive !== viewModeActive) {
      this.announce(viewModeActive ? 'View mode' : 'Edit mode');
    }
    // Hiding the active layer makes the other one active
    const { active } = prevProps.rdfLayers;
    if (active !== rdfLayers.active && !rdfLayers.shown[active]) {
      this.announce(`${layerNames[rdfLayers.active]} is now the active layer`);
    }
  }

  render() {
    return (
      <React.Fragment>
        <div style={topColumn}>
          {this.props.saveFailed ? <SaveFailedMessage /> : null}
          {this.props.openFailed ? <OpenFailedMessage /> : null}
          {this.props.viewModeActive ? <ViewToolbarContainer /> : null}
          <DeletionMessage />
        </div>
        {this.props.rdfDiagram ? <LayerPanelContainer /> : null}
        {this.props.rdfDiagram ? (
          <QuickPickContainer onMessage={this.announce} />
        ) : null}
        <ZoomControlsContainer />
        <div aria-live="polite" style={visuallyHidden}>
          <span key={this.state.count}>{this.state.message}</span>
        </div>
      </React.Fragment>
    );
  }
}
