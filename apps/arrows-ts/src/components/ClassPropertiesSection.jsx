import React, { useRef, useState } from 'react';
import { builtInPrefixes, isReserved, nameToIri } from '../model/rdf/names';
import { ownProperties } from '../model/rdf/nodeProperties';
import { SavedField } from './NodeNameFields';
import { PredicateCombobox } from './PredicateCombobox';
import {
  AddButton,
  newRowId,
  noXsdMatch,
  RemoveButton,
  RowError,
  Section,
  useRowIds,
  xsdGroups,
} from './sectionParts';

const xsd = builtInPrefixes.find(({ prefix }) => prefix === 'xsd').namespace;

const PropertyRow = ({
  rdf,
  row,
  number,
  refusal,
  onSaveName,
  onSetRange,
  onRemove,
}) => {
  const [error, setError] = useState(null);
  const rangeIri = nameToIri(row.range, rdf).iri;
  const errorId = `property-${row.id}-error`;
  return (
    <>
      <div className="rdf-row">
        <div className="rdf-grow">
          <SavedField
            aria-label={`Name, property ${number}`}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            placeholder="such as birthDate"
            title={row.name}
            autoFocus={row.key === undefined}
            value={row.name}
            isValid={(text) => {
              const message = refusal(text);
              setError(message);
              return !message;
            }}
            onInvalid={(isInvalid) => !isInvalid && setError(null)}
            onSave={(text) => onSaveName(text.trim())}
          />
        </div>
        <div
          className="rdf-range"
          title={
            rangeIri && !rangeIri.startsWith(xsd)
              ? `${row.range} is not an xsd: type, so the property has no range.`
              : row.range
          }
        >
          <PredicateCombobox
            floating
            label={`Range, property ${number}`}
            placeholder="Any value"
            value={row.range}
            groups={xsdGroups}
            rdf={rdf}
            shortPrefix="xsd:"
            noMatchText={noXsdMatch}
            onChoose={onSetRange}
            onClear={() => onSetRange('')}
          />
        </div>
        <RemoveButton
          label={`Remove property ${row.name || number}`}
          onClick={onRemove}
        />
      </div>
      {error ? <RowError id={errorId}>{error}</RowError> : null}
    </>
  );
};

// The datatype properties of one class (UX-I10). A new property is not part of
// the diagram until it has a name.
export const ClassPropertiesSection = ({
  diagram,
  node,
  onSetProperty,
  onDeleteProperty,
  onRenameProperty,
}) => {
  const [pending, setPending] = useState([]);
  const { idOf, bind, move } = useRowIds();
  const root = useRef(null);
  const { rdf } = diagram;

  const changePending = (id, change) =>
    setPending((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...change } : row))
    );
  const dropPending = (id) =>
    setPending((rows) => rows.filter((row) => row.id !== id));

  const rows = [
    ...ownProperties(node, rdf).map(({ key, value }) => ({
      id: idOf(key),
      key,
      name: key.trim(),
      range: String(value),
    })),
    ...pending,
  ];

  // Why the name cannot be given to the row, or null
  const refusal = (row, text) => {
    const name = text.trim();
    if (!name || name === row.name) {
      return null;
    }
    const { iri } = nameToIri(name, rdf);
    if (isReserved(iri)) {
      return 'Names from rdf, rdfs, owl and xsd cannot be used here. Use the rdfs rows for notes and links.';
    }
    const isThere = Object.keys(node.properties).some(
      (key) => key !== row.key && nameToIri(key, rdf).iri === iri
    );
    return isThere
      ? `This class already has “${name}”. Choose another name.`
      : null;
  };

  const saveName = (row, name) => {
    if (!name) {
      return;
    }
    if (row.key === undefined) {
      bind(name, row.id);
      dropPending(row.id);
      onSetProperty(name, row.range);
    } else if (name !== row.name) {
      move(row.key, name);
      onRenameProperty(row.key, name);
    }
  };

  return (
    <Section
      title="Datatype properties"
      explanation="values that individuals of this class can have"
    >
      <div ref={root}>
        {rows.length > 0 ? (
          <div className="rdf-row rdf-columns">
            <span className="rdf-grow">Name</span>
            <span className="rdf-range">Range</span>
            <span className="rdf-remove" />
          </div>
        ) : null}
        {rows.map((row, index) => (
          <PropertyRow
            key={row.id}
            rdf={rdf}
            row={row}
            number={index + 1}
            refusal={(text) => refusal(row, text)}
            onSaveName={(name) => saveName(row, name)}
            onSetRange={(range) =>
              row.key === undefined
                ? changePending(row.id, { range })
                : onSetProperty(row.key, range)
            }
            onRemove={() => {
              if (row.key === undefined) {
                dropPending(row.id);
              } else {
                onDeleteProperty(row.key);
              }
              root.current.nextElementSibling.focus();
            }}
          />
        ))}
      </div>
      <AddButton
        content="Add Datatype property"
        onClick={() =>
          setPending((current) => [
            ...current,
            { id: newRowId(), name: '', range: '' },
          ])
        }
      />
    </Section>
  );
};
