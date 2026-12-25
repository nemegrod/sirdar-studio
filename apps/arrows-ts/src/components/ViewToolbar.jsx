import React, { Component } from 'react';
import { Button, Segment } from 'semantic-ui-react';

export class ViewToolbar extends Component {
  componentDidMount() {
    this.slider.focus();
  }

  render() {
    const {
      density,
      moving,
      anyPinned,
      onDensityChange,
      onUnpinAll,
      onReset,
      onKeep,
    } = this.props;

    return (
      <Segment
        role="toolbar"
        aria-label="View mode"
        data-own-keys
        data-moving={moving}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px 12px',
          margin: 0,
          padding: '3px 12px',
          pointerEvents: 'auto',
        }}
      >
        <strong>View mode</strong>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Denser</span>
          <input
            type="range"
            aria-label="Density"
            min={0}
            max={100}
            value={density}
            onChange={(event) => onDensityChange(Number(event.target.value))}
            ref={(element) => (this.slider = element)}
            style={{ width: 120 }}
          />
          <span>Sparser</span>
        </span>
        <Button
          size="tiny"
          style={{ margin: 0 }}
          content="Unpin all"
          disabled={!anyPinned}
          onClick={onUnpinAll}
        />
        <Button
          size="tiny"
          style={{ margin: 0 }}
          content="Reset layout and edit"
          onClick={onReset}
        />
        <Button
          primary
          size="tiny"
          style={{ margin: 0 }}
          content="Keep layout and edit"
          onClick={onKeep}
        />
      </Segment>
    );
  }
}
