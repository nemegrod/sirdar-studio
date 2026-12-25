import React, { Component } from 'react';
import { Form } from 'semantic-ui-react';
import { labelOf, panelIriText, readPanelIri } from '../model/rdf/nodeNames';
import { RowError, Section } from './sectionParts';

// The IRI of one class or individual (UX-I7), the label of several (UX-I3), and
// the two kinds of text field of the panel. What they show and what a text means
// comes from `model/rdf/nodeNames` and the reducer.

// Saves while the user types, so that the canvas follows. The field keeps the
// typed text until it loses the focus, since a name such as `ex:Person` leaves
// the label empty.
export class LabelField extends Component {
  state = { text: null };

  render() {
    const { value, onSave, ...inputProps } = this.props;
    const { text } = this.state;
    return (
      <input
        type="text"
        autoComplete="off"
        {...inputProps}
        value={text === null ? value : text}
        onChange={(event) => {
          this.setState({ text: event.target.value });
          onSave(event.target.value);
        }}
        onBlur={() => this.setState({ text: null })}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            // The form would otherwise press its first button
            event.preventDefault();
          } else if (event.key === 'Escape') {
            event.target.blur();
          }
        }}
      />
    );
  }
}

// Saved when the field loses the focus, and in an input on Enter, if the text has
// changed. In a text area Enter makes a new line. Escape restores it. A text that `isValid` refuses stays and is not saved.
export class SavedField extends Component {
  state = { text: null };

  componentDidUpdate(prevProps) {
    // Changed from outside, for example by undo
    if (prevProps.value !== this.props.value) {
      this.reset();
    }
  }

  reset() {
    this.setState({ text: null });
    this.props.onInvalid?.(false);
  }

  save() {
    const { value, isValid, onInvalid, onSave } = this.props;
    const { text } = this.state;
    if (text === null) {
      return;
    }
    if (isValid && !isValid(text)) {
      onInvalid(true);
      return;
    }
    this.reset();
    if (text !== value) {
      onSave(text);
    }
  }

  render() {
    const {
      value,
      isValid,
      onInvalid,
      onSave,
      as: Element = 'input',
      ...inputProps
    } = this.props;
    const { text } = this.state;
    return (
      <Element
        type={Element === 'input' ? 'text' : undefined}
        autoComplete="off"
        spellCheck={false}
        {...inputProps}
        value={text === null ? value : text}
        onChange={(event) => {
          this.setState({ text: event.target.value });
          onInvalid?.(false);
        }}
        onBlur={() => this.save()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && Element === 'input') {
            event.preventDefault();
            this.save();
          } else if (event.key === 'Escape') {
            this.reset();
          }
        }}
      />
    );
  }
}

export class NodeNameFields extends Component {
  state = { unknownPrefix: null };

  // The prefix that refuses the text
  isValid = (text) => {
    this.unknownPrefix = readPanelIri(
      text,
      this.props.diagram.rdf
    ).unknownPrefix;
    return this.unknownPrefix === undefined;
  };

  render() {
    const { diagram, node, onSetIri } = this.props;
    const { unknownPrefix } = this.state;
    const iri = panelIriText(node, diagram.rdf);
    const id = `node-iri-${node.id}`;
    return (
      <Section
        title="IRI"
        explanation="follows the label until set manually"
        htmlFor={id}
      >
        <div className="rdf-row">
          <div className="rdf-grow">
            <SavedField
              id={id}
              aria-invalid={unknownPrefix !== null}
              aria-describedby={
                unknownPrefix === null ? undefined : `${id}-error`
              }
              placeholder="Made from the label"
              title={iri}
              value={iri}
              isValid={this.isValid}
              onInvalid={(isInvalid) =>
                this.setState({
                  unknownPrefix: isInvalid ? this.unknownPrefix : null,
                })
              }
              onSave={(text) => onSetIri(readPanelIri(text, diagram.rdf).name)}
            />
          </div>
        </div>
        {unknownPrefix === null ? null : (
          <RowError id={`${id}-error`}>
            The prefix “{unknownPrefix}” is not known. Add it under “Namespaces”
            in the general panel, shown when nothing is selected.
          </RowError>
        )}
      </Section>
    );
  }
}

// One label for all the selected nodes
export const CommonLabelField = ({ diagram, nodes, onSetLabel }) => {
  const labels = new Set(nodes.map((node) => labelOf(node, diagram.rdf)));
  const [label] = labels;
  return (
    <div data-own-keys style={{ marginBottom: '1em' }}>
      <Form.Field>
        <label htmlFor="common-label">rdfs:label</label>
        <LabelField
          id="common-label"
          placeholder={labels.size > 1 ? '<different labels>' : undefined}
          value={labels.size > 1 ? '' : label}
          onSave={onSetLabel}
        />
      </Form.Field>
    </div>
  );
};
