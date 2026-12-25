import React from 'react';
import { Button, Segment } from 'semantic-ui-react';

const button = { margin: 0 };

export const ZoomControls = ({
  atSmallestScale,
  onZoomIn,
  onZoomOut,
  onFit,
}) => (
  <Segment
    role="group"
    aria-label="Zoom"
    data-own-keys
    style={{
      position: 'absolute',
      right: 12,
      bottom: 12,
      display: 'flex',
      gap: 4,
      margin: 0,
      padding: 4,
    }}
  >
    {/* The attribute `disabled` would take the focus and the title away */}
    <Button
      size="tiny"
      icon="zoom-out"
      aria-label="Zoom out"
      aria-disabled={atSmallestScale}
      title={
        atSmallestScale ? 'The drawing is at its smallest size' : 'Zoom out'
      }
      style={
        atSmallestScale
          ? { ...button, opacity: 0.45, cursor: 'default' }
          : button
      }
      onClick={onZoomOut}
    />
    <Button
      size="tiny"
      icon="zoom-in"
      aria-label="Zoom in"
      title="Zoom in"
      style={button}
      onClick={onZoomIn}
    />
    <Button
      size="tiny"
      content="Fit"
      title="Fit the whole drawing"
      style={button}
      onClick={onFit}
    />
  </Segment>
);
