import React, { Component } from 'react';
import { Dropdown, Form, Label } from 'semantic-ui-react';
import { ONTOLOGY } from '../model/rdf/layers';
import { className, classText } from '../model/rdf/nodeNames';
import { resolveArrows } from '../model/rdf/predicates';
import { EditOnlyButton, editOnlyTitle } from './EditOnlyButton';
import { Section } from './sectionParts';

const styles = {
  list: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  type: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    margin: 0,
    overflowWrap: 'anywhere',
  },
  remove: { margin: 0, padding: 4 },
  none: { color: '#666', marginBottom: 8 },
  line: { color: '#666', marginBottom: 8 },
};

// The types of the selected individuals (UX-I4). `diagram` is the whole diagram,
// so that types are listed also with Ontology hidden. For one individual they are
// a row of the dense panel, with the IRI of each class (UX-I12).
export class TypesSection extends Component {
  focusAdd() {
    this.add.querySelector('input').focus();
  }

  // The arrows that give the selected individuals the class
  typeArrows(arrows, classId) {
    return arrows.filter(
      ({ kind, from, to }) =>
        kind === 'type' &&
        to.id === classId &&
        this.props.individualIds.includes(from.id)
    );
  }

  remove(arrows) {
    this.props.onRemoveTypes(
      Object.fromEntries(arrows.map(({ id }) => [id, true]))
    );
    this.focusAdd();
  }

  render() {
    const { diagram, individualIds, viewModeActive, onAddTypes } = this.props;
    const arrows = resolveArrows(diagram);
    const classes = diagram.nodes
      .filter((node) => node.layer === ONTOLOGY)
      .map((node) => {
        const typeArrows = this.typeArrows(arrows, node.id);
        const count = new Set(typeArrows.map(({ from }) => from.id)).size;
        return { node, name: className(node, diagram.rdf), typeArrows, count };
      });
    const types = classes.filter(({ count }) => count > 0);
    const options = classes
      .filter(({ count }) => count < individualIds.length)
      .map(({ node, name }) => ({ key: node.id, value: node.id, text: name }));
    const isOne = individualIds.length === 1;

    const list =
      types.length === 0 ? (
        <div style={styles.none}>No types</div>
      ) : (
        <div style={styles.list}>
          {types.map(({ node, name, typeArrows, count }) => {
            const text = isOne ? classText(node, diagram.rdf) : name;
            return (
              <Label key={node.id} style={styles.type}>
                <span className={isOne ? 'rdf-text' : undefined} title={text}>
                  {count < individualIds.length ? `${text} (some)` : text}
                </span>
                <EditOnlyButton
                  viewModeActive={viewModeActive}
                  type="button"
                  basic
                  size="mini"
                  icon="close"
                  aria-label={`Remove type ${text}`}
                  style={styles.remove}
                  onClick={() => this.remove(typeArrows)}
                />
              </Label>
            );
          })}
        </div>
      );

    const add = (
      <div
        ref={(element) => (this.add = element)}
        className="rdf-add-type"
        title={viewModeActive ? editOnlyTitle : undefined}
      >
        <Dropdown
          fluid
          search
          selection
          // Each choice is an action, so no value is kept, and moving
          // through the list adds nothing
          value=""
          selectOnBlur={false}
          selectOnNavigation={false}
          openOnFocus={false}
          aria-label="Add type"
          searchInput={{ 'aria-label': 'Add type' }}
          placeholder={
            classes.length === 0 ? 'No classes in the diagram' : 'Add type'
          }
          noResultsMessage="No other classes"
          disabled={viewModeActive || classes.length === 0}
          options={options}
          onChange={(event, { value }) => {
            if (value) {
              onAddTypes(
                individualIds,
                individualIds.map(() => value)
              );
            }
          }}
        />
      </div>
    );

    return isOne ? (
      <Section
        title="Types"
        explanation="the classes this individual belongs to"
      >
        <div className="rdf-types">
          {list}
          {add}
        </div>
      </Section>
    ) : (
      <div data-own-keys style={{ marginBottom: '1em' }}>
        <Form.Field>
          <label>Types</label>
          <div style={styles.line}>
            The classes this belongs to (rdf:type). Not required.
          </div>
          {list}
          {add}
        </Form.Field>
      </div>
    );
  }
}
