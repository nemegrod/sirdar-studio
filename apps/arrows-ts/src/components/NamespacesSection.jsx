import React, { Component } from 'react';
import { Button, Divider, Form, Icon } from 'semantic-ui-react';
import { builtInPrefixes } from '../model/rdf/names';
import {
  prefixInUse,
  validateNamespace,
  validatePrefix,
} from '../model/rdf/namespaces';

const notAbsolute = 'Enter an absolute IRI that ends in /, # or :.';

const prefixError = (result, prefix) =>
  ({
    exists: `The prefix “${prefix}” is already in the table.`,
    syntax:
      'A prefix starts with a letter and holds letters, digits, _, - and . (not last).',
    kept: 'http, https and urn are kept for full IRIs.',
  }[result] || null);

const namespaceError = (text) =>
  validateNamespace(text) ? notAbsolute : null;

const styles = {
  table: { width: '100%', tableLayout: 'fixed', borderSpacing: '0 4px' },
  heading: { textAlign: 'left', fontWeight: 'bold', paddingRight: 4 },
  cell: { verticalAlign: 'top', paddingRight: 4 },
  builtIn: { overflowWrap: 'anywhere', color: '#666' },
  input: { padding: '6px 8px' },
  error: { color: '#9f3a38', marginTop: 2, overflowWrap: 'anywhere' },
  add: { display: 'flex', gap: 4, alignItems: 'flex-start', marginTop: 4 },
  line: { color: '#666', marginTop: 4, marginBottom: 8 },
};

let instances = 0;

// An input with its error text below it
const TextInput = React.forwardRef(({ error, ...props }, ref) => {
  const [id] = React.useState(() => `namespace-error-${++instances}`);
  return (
    <>
      <div className={`ui fluid input ${error ? 'error' : ''}`}>
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          style={styles.input}
          ref={ref}
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
          {...props}
        />
      </div>
      {error ? (
        <div id={id} style={styles.error}>
          {error}
        </div>
      ) : null}
    </>
  );
});

// A stored value, saved on Enter or blur if it has changed and is valid. Escape
// restores it. `validate` returns an error text or null.
class StoredField extends Component {
  state = { text: null, error: null };

  componentDidUpdate(prevProps) {
    // Changed from outside, for example by undo
    if (prevProps.value !== this.props.value) {
      this.setState({ text: null, error: null });
    }
  }

  save() {
    const { value, validate, onSave } = this.props;
    if (this.state.text === null) {
      return;
    }
    const text = this.state.text.trim();
    const error = text === value ? null : validate(text);
    if (error) {
      this.setState({ error });
      return;
    }
    this.setState({ text: null, error: null });
    if (text !== value) {
      onSave(text);
    }
  }

  handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      // The form would otherwise press its first button
      event.preventDefault();
      this.save();
    } else if (event.key === 'Escape') {
      this.setState({ text: null, error: null });
    }
  };

  render() {
    const { value, validate, onSave, ...inputProps } = this.props;
    const { text, error } = this.state;
    return (
      <TextInput
        {...inputProps}
        error={error}
        value={text === null ? value : text}
        onChange={(event) =>
          this.setState({ text: event.target.value, error: null })
        }
        onBlur={() => this.save()}
        onKeyDown={this.handleKeyDown}
      />
    );
  }
}

const emptyEntry = {
  prefix: '',
  namespace: '',
  prefixError: null,
  namespaceError: null,
};

// The base IRI and the prefixes of an RDF diagram (UX-N1, UX-N2)
export class NamespacesSection extends Component {
  state = emptyEntry;
  newPrefix = React.createRef();

  add() {
    const { diagram, onSetPrefix } = this.props;
    const prefix = this.state.prefix.trim();
    const namespace = this.state.namespace.trim();
    const errors = {
      prefixError: prefixError(validatePrefix(prefix, diagram.rdf), prefix),
      namespaceError: namespaceError(namespace),
    };
    if (errors.prefixError || errors.namespaceError) {
      this.setState(errors);
      return;
    }
    onSetPrefix(null, prefix, namespace);
    this.setState(emptyEntry);
    this.newPrefix.current.focus();
  }

  remove(prefix) {
    this.props.onRemovePrefix(prefix);
    // The button goes away, and the focus would end up on the canvas
    this.newPrefix.current.focus();
  }

  renderNewInput(key, label, ref) {
    return (
      <TextInput
        ref={ref}
        aria-label={label}
        placeholder={label}
        value={this.state[key]}
        error={this.state[`${key}Error`]}
        onChange={(event) =>
          this.setState({
            [key]: event.target.value,
            [`${key}Error`]: null,
          })
        }
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            this.add();
          } else if (event.key === 'Escape') {
            this.setState({ [key]: '', [`${key}Error`]: null });
          }
        }}
      />
    );
  }

  renderOwnRow({ prefix, namespace }, index) {
    const { diagram, onSetPrefix } = this.props;
    const inUse = prefixInUse(prefix, diagram);
    const inUseTitle = inUse
      ? `“${prefix}” is in use and cannot be removed or renamed`
      : undefined;
    return (
      <tr key={index}>
        <td style={styles.cell} title={inUseTitle}>
          <StoredField
            aria-label={`Prefix ${prefix}`}
            readOnly={inUse}
            value={prefix}
            validate={(text) =>
              prefixError(validatePrefix(text, diagram.rdf, prefix), text)
            }
            onSave={(text) => onSetPrefix(prefix, text, namespace)}
          />
        </td>
        <td style={styles.cell}>
          <StoredField
            aria-label={`Namespace of ${prefix}`}
            title={namespace}
            value={namespace}
            validate={namespaceError}
            onSave={(text) => onSetPrefix(prefix, prefix, text)}
          />
        </td>
        <td style={styles.cell} title={inUseTitle}>
          <Button
            type="button"
            basic
            size="mini"
            icon="trash alternate outline"
            aria-label={`Remove prefix ${prefix}`}
            disabled={inUse}
            onClick={() => this.remove(prefix)}
            style={{ margin: 0 }}
          />
        </td>
      </tr>
    );
  }

  render() {
    const { diagram, onSetBaseIri } = this.props;
    const { baseIri, prefixes } = diagram.rdf;
    return (
      <div data-own-keys>
        <Divider horizontal clearing style={{ paddingTop: 50 }}>
          Namespaces
        </Divider>
        <p style={styles.line}>Names become IRIs with these.</p>
        <Form.Field>
          <label>Base IRI</label>
          <StoredField
            aria-label="Base IRI"
            value={baseIri}
            validate={namespaceError}
            onSave={onSetBaseIri}
          />
          <div style={styles.line}>
            Added in front of a name that has no prefix.
          </div>
        </Form.Field>
        <Form.Field>
          <div style={styles.line}>
            A prefix is a short form of a namespace, as in foaf:Person.
          </div>
          <table style={styles.table}>
            <colgroup>
              <col style={{ width: '30%' }} />
              <col />
              <col style={{ width: 36 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={styles.heading}>Prefix</th>
                <th style={styles.heading}>Namespace</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {builtInPrefixes.map(({ prefix, namespace }) => (
                <tr key={prefix} title="Built in">
                  <td style={{ ...styles.cell, ...styles.builtIn }}>
                    {prefix}
                  </td>
                  <td style={{ ...styles.cell, ...styles.builtIn }}>
                    {namespace}
                  </td>
                  <td style={styles.cell}>
                    <Icon name="lock" role="img" aria-label="Built in" />
                  </td>
                </tr>
              ))}
              {prefixes.map((entry, index) => this.renderOwnRow(entry, index))}
            </tbody>
          </table>
          <div style={styles.add}>
            <div style={{ width: '30%' }}>
              {this.renderNewInput('prefix', 'Prefix', this.newPrefix)}
            </div>
            <div style={{ flex: 1 }}>
              {this.renderNewInput('namespace', 'Namespace')}
            </div>
          </div>
          <Button
            type="button"
            basic
            color="black"
            floated="right"
            size="tiny"
            icon="plus"
            content="Add prefix"
            onClick={() => this.add()}
            style={{ marginTop: 6 }}
          />
        </Form.Field>
      </div>
    );
  }
}
