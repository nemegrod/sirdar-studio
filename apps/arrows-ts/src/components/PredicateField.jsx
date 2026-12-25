import React from 'react';
import { Form } from 'semantic-ui-react';
import { nameToIri } from '../model/rdf/names';
import { predicateGroups, resolveArrows } from '../model/rdf/predicates';
import { PredicateCombobox, predicateListTexts } from './PredicateCombobox';

const muted = { color: '#666' };

const field = (content) => (
  <Form.Field>
    <label>Predicate</label>
    {content}
  </Form.Field>
);

// The predicate of the selected arrows (UX-I2). `diagram` is the whole diagram,
// so that the list is the same with a layer hidden.
export const PredicateField = ({ diagram, relationshipIds, onChoose }) => {
  const resolved = resolveArrows(diagram);
  const arrows = relationshipIds.flatMap(
    (id) => resolved.find((arrow) => arrow.id === id) || []
  );
  const kinds = new Set(arrows.map(({ kind }) => kind));
  if (kinds.size === 0) {
    return null;
  }
  if (kinds.size > 1) {
    return field(
      <div style={muted}>Select arrows that are all between classes, or all between
        individuals, to set a predicate.</div>
    );
  }
  const [kind] = kinds;
  if (kind === 'type') {
    return field(
      <>
        <div>rdf:type</div>
        <div style={muted}>
          Says that the individual belongs to the class. It cannot be changed.
        </div>
      </>
    );
  }

  const iris = new Set(
    arrows.map(({ name }) => nameToIri(name, diagram.rdf).iri)
  );
  const value = iris.size === 1 ? arrows[0].name : '';
  const groups = predicateGroups(diagram, relationshipIds);

  return field(
    <div data-own-keys>
      <PredicateCombobox
        label="Predicate"
        placeholder={
          iris.size === 1 ? 'No predicate' : '<different predicates>'
        }
        value={value}
        groups={groups}
        rdf={diagram.rdf}
        {...predicateListTexts(kind, groups)}
        onChoose={onChoose}
      />
      <div style={muted}>How the start of the arrow is related to its end.</div>
    </div>
  );
};
