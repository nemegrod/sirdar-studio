import React, { Component } from 'react';
import { Segment } from 'semantic-ui-react';
import { predicateGroups } from '../model/rdf/predicates';
import { PredicateCombobox, predicateListTexts } from './PredicateCombobox';

const width = 320;
const edge = 12;
const gap = 8;

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

// Below the arrow, or above it if there is no room, always inside the canvas
const place = (anchor, canvasSize, height) => {
  // Its own height comes first, without a limit
  if (height === null) {
    return {};
  }
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - height;
  const maxTop = canvasSize.height - edge - height;
  const top = clamp(
    below > maxTop && above >= edge ? above : below,
    edge,
    Math.max(edge, maxTop)
  );
  return {
    left: clamp(anchor.x - width / 2, edge, canvasSize.width - edge - width),
    top,
    maxHeight: canvasSize.height - edge - top,
  };
};

class Popup extends Component {
  // The height when it opened, so that it stays in place while the list changes
  state = { height: null };

  componentDidMount() {
    const { height } = this.element.getBoundingClientRect();
    this.setState({ height: Math.ceil(height) });
    document.addEventListener('mousedown', this.handleMouseDown, true);
  }

  componentWillUnmount() {
    document.removeEventListener('mousedown', this.handleMouseDown, true);
  }

  handleMouseDown = ({ target }) => {
    if (!this.element.contains(target)) {
      this.props.onCancel();
    }
  };

  render() {
    const { anchor, canvasSize, diagram, kind, relationshipIds, newClass } =
      this.props;
    const groups = predicateGroups(diagram, relationshipIds);

    return (
      <div
        ref={(element) => (this.element = element)}
        data-own-keys
        // A press beside the input leaves the focus, and so the keys, in it
        onMouseDown={(event) => {
          if (event.target.tagName !== 'INPUT') event.preventDefault();
        }}
        // Tab closes the popup, and the focus goes back to the canvas
        onKeyDown={(event) => event.key === 'Tab' && event.preventDefault()}
        style={{
          position: 'absolute',
          width,
          display: 'flex',
          ...place(anchor, canvasSize, this.state.height),
        }}
      >
        <Segment
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            margin: 0,
            padding: 8,
          }}
        >
          <PredicateCombobox
            autoFocus
            label="Predicate"
            placeholder="Search or type a name"
            groups={groups}
            rdf={diagram.rdf}
            highlight={newClass ? 'rdfs:subClassOf' : undefined}
            {...predicateListTexts(kind, groups)}
            onChoose={this.props.onChoose}
            onCancel={this.props.onCancel}
            onRefused={this.props.onMessage}
          />
        </Segment>
      </div>
    );
  }
}

// `arrow` is the first arrow of the choice, or null when the popup is closed.
// The popup is made anew for another arrow.
export const QuickPick = ({ arrow, ...props }) =>
  arrow ? <Popup key={arrow.id} kind={arrow.kind} {...props} /> : null;
