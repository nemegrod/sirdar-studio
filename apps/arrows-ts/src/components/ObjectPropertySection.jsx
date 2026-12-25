import React from 'react';
import { Form } from 'semantic-ui-react';
import { isReserved, nameToIri } from '../model/rdf/names';
import {
  getPropertySettings,
  otherObjectProperties,
  resolveArrows,
} from '../model/rdf/predicates';
import { PredicateCombobox } from './PredicateCombobox';

const flags = [
  ['functional', 'Functional', 'At most one value for each thing'],
  ['transitive', 'Transitive', 'If A links to B and B to C, then A links to C'],
  ['symmetric', 'Symmetric', 'Works both ways'],
];
const references = [
  ['subPropertyOf', 'Subproperty of', 'A more general object property.'],
  ['inverseOf', 'Inverse of', 'The property that points the other way.'],
];

const styles = {
  line: { color: '#666', marginBottom: 8, overflowWrap: 'anywhere' },
  flag: { display: 'flex', alignItems: 'center', gap: 8 },
  checkbox: { width: 15, height: 15, margin: 0, accentColor: '#2185d0' },
  description: { color: '#666', marginLeft: 23 },
  below: { color: '#666', marginTop: 4 },
};

// The one object property of the arrows, or null if they do not share one
const sharedProperty = (diagram, relationshipIds) => {
  const resolved = resolveArrows(diagram);
  const arrows = relationshipIds.flatMap(
    (id) => resolved.find((arrow) => arrow.id === id) || []
  );
  if (arrows.length === 0 || arrows.some(({ kind }) => kind !== 'classes')) {
    return null;
  }
  const iris = new Set(
    arrows.map(({ name }) => nameToIri(name, diagram.rdf).iri)
  );
  const [iri] = iris;
  return iris.size === 1 && iri !== null && !isReserved(iri)
    ? { name: arrows[0].name, iri }
    : null;
};

// The settings of an object property (UX-I5). They belong to the property, so
// they are read from and written to the whole diagram.
export const ObjectPropertySection = ({
  diagram,
  relationshipIds,
  onChange,
}) => {
  const property = sharedProperty(diagram, relationshipIds);
  if (!property) {
    return null;
  }
  const { name, iri } = property;
  const settings = getPropertySettings(diagram, name);
  const groups = otherObjectProperties(diagram, name);
  const set = (key, value) => onChange(name, { ...settings, [key]: value });
  const refuse = (other) =>
    nameToIri(other, diagram.rdf).iri === iri
      ? 'Choose another property.'
      : null;

  return (
    <div data-own-keys>
      <Form.Field>
        <label>Object property</label>
        <div style={styles.line}>
          Applies to every “{name}” arrow between classes. Domain and range
          follow from where the arrows start and end.
        </div>
        {flags.map(([key, label, description]) => (
          <div key={key} style={{ marginBottom: 6 }}>
            <span style={styles.flag}>
              <input
                type="checkbox"
                id={`object-property-${key}`}
                aria-describedby={`object-property-${key}-line`}
                checked={settings[key]}
                onChange={(event) => set(key, event.target.checked)}
                style={styles.checkbox}
              />
              <label
                htmlFor={`object-property-${key}`}
                style={{ fontWeight: 'normal', margin: 0 }}
              >
                {label}
              </label>
            </span>
            <div id={`object-property-${key}-line`} style={styles.description}>
              {description}
            </div>
          </div>
        ))}
      </Form.Field>
      {references.map(([key, label, description]) => (
        <Form.Field key={key}>
          <label>{label}</label>
          <PredicateCombobox
            key={iri}
            label={label}
            placeholder="None"
            value={settings[key]}
            groups={groups}
            rdf={diagram.rdf}
            newNameText={(other) => `Use “${other}”`}
            refuse={refuse}
            onChoose={(other) => set(key, other)}
            onClear={() => set(key, '')}
          />
          <div style={styles.below}>{description}</div>
        </Form.Field>
      ))}
    </div>
  );
};
