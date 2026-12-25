import React, { useRef, useState } from 'react';
import { nameToIri } from '../model/rdf/names';
import {
  ownProperties,
  propertyChoices,
  rdfsNames,
  valueType,
  writeValue,
} from '../model/rdf/nodeProperties';
import { SavedField } from './NodeNameFields';
import { PredicateCombobox } from './PredicateCombobox';
import {
  AddButton,
  newRowId,
  noXsdMatch,
  RemoveButton,
  Section,
  useRowIds,
  xsdGroups,
} from './sectionParts';

const short = (type) => type.replace(/^xsd:/, '');

// The type of a value in its narrow column (UX-I11)
const ValueType = ({ name, info, rdf, onChoose }) => {
  const [searching, setSearching] = useState(false);
  const button = useRef(null);

  if (info.case !== 'choose') {
    const [text, title] =
      info.case === 'written'
        ? ['in value', 'The type is written in the value.']
        : [
            short(info.type),
            info.case === 'ontology'
              ? `${info.type}, from the ontology`
              : `${info.type}, set on this value`,
          ];
    return (
      <span className="rdf-text rdf-muted" title={title}>
        {text}
      </span>
    );
  }

  const close = () => {
    setSearching(false);
    // After the search has let go of the focus
    setTimeout(() => button.current?.focus());
  };
  const choose = (type) => {
    onChoose(type);
    close();
  };
  return (
    <>
      <button
        type="button"
        ref={button}
        className="rdf-type"
        aria-label={`Type of ${name}`}
        title={`${info.type ?? 'xsd:string (plain text)'}. Choose a type`}
        onClick={() => setSearching(true)}
      >
        <span className="rdf-text">{short(info.type ?? 'xsd:string')}</span>
        <i aria-hidden="true" className="caret down icon" />
      </button>
      {/* Over the row, so that no row moves */}
      {searching ? (
        <div
          className="rdf-type-search"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setSearching(false);
            }
          }}
        >
          <PredicateCombobox
            floating
            openOnMount
            label={`Type of ${name}`}
            placeholder="xsd:string (plain text)"
            value={info.type ?? ''}
            groups={xsdGroups}
            rdf={rdf}
            shortPrefix="xsd:"
            noMatchText={noXsdMatch}
            onChoose={choose}
            onClear={() => choose('')}
            onCancel={close}
          />
        </div>
      ) : null}
    </>
  );
};

// The values of one individual (UX-I11). A new property is not part of the
// diagram until it has a value.
export const IndividualPropertiesSection = ({
  diagram,
  node,
  onSetProperty,
  onDeleteProperty,
  onAddRdfs,
}) => {
  const [pending, setPending] = useState([]);
  const [searching, setSearching] = useState(false);
  const { idOf, bind } = useRowIds();
  const add = useRef(null);
  const { rdf } = diagram;
  const iriOf = (name) => nameToIri(name, rdf).iri;

  const dropPending = (id) =>
    setPending((rows) => rows.filter((row) => row.id !== id));

  const rows = [
    ...ownProperties(node, rdf).map(({ key }) => ({
      id: idOf(key),
      key,
      name: key.trim(),
    })),
    ...pending,
  ];

  // For a row that is not saved yet, the type that was chosen for it
  const infoOf = (row) => {
    const info = valueType(diagram, node, row.key ?? row.name);
    return row.key === undefined && info.case === 'choose'
      ? { ...info, type: row.type }
      : info;
  };

  const saveValue = (row, info, text) => {
    // A range from the ontology is not written in the value
    const type =
      info.case === 'own' || info.case === 'choose' ? info.type : undefined;
    if (row.key !== undefined) {
      onSetProperty(row.key, writeValue(text, type));
    } else if (text !== '') {
      bind(row.name, row.id);
      dropPending(row.id);
      onSetProperty(row.name, writeValue(text, type));
    }
  };

  const chooseType = (row, info, type) =>
    row.key === undefined
      ? setPending((current) =>
          current.map((other) =>
            other.id === row.id ? { ...other, type: type || undefined } : other
          )
        )
      : onSetProperty(row.key, writeValue(info.text, type));

  const focusAdd = () => add.current?.querySelector('button')?.focus();

  const closeSearch = () => {
    setSearching(false);
    // After the button is back
    setTimeout(focusAdd);
  };

  const refuse = (name) => {
    const iri = iriOf(name);
    if (rdfsNames.some((rdfsName) => iriOf(rdfsName) === iri)) {
      return null;
    }
    const isThere = rows.some((row) => iriOf(row.name) === iri);
    return isThere ? `This individual already has “${name}”.` : null;
  };

  const choose = (name) => {
    setSearching(false);
    const rdfsName = rdfsNames.find((other) => iriOf(other) === iriOf(name));
    if (rdfsName) {
      onAddRdfs(rdfsName);
    } else {
      setPending((current) => [...current, { id: newRowId(), name }]);
    }
  };

  const renderSearch = () => {
    const groups = propertyChoices(diagram, node.id);
    return (
      <div
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setSearching(false);
          }
        }}
      >
        <PredicateCombobox
          floating
          openOnMount
          label="Property"
          placeholder="Search or type a property name"
          groups={groups}
          rdf={rdf}
          newNameText={(name) => `New property “${name}”`}
          emptyLine={
            groups.every(({ title }) => title === 'rdfs')
              ? 'No properties yet. Type a name to add one.'
              : undefined
          }
          refuse={refuse}
          onChoose={choose}
          onCancel={closeSearch}
        />
      </div>
    );
  };

  return (
    <Section
      title="Datatype properties"
      explanation="this individual's own values"
    >
      {rows.length > 0 ? (
        <div className="rdf-row rdf-columns">
          <span className="rdf-name">Name</span>
          <span className="rdf-grow">Value</span>
          <span className="rdf-value-type" />
          <span className="rdf-remove" />
        </div>
      ) : null}
      {rows.map((row) => {
        const info = infoOf(row);
        return (
          <div key={row.id} className="rdf-row">
            <span className="rdf-name rdf-text" title={row.name}>
              {row.name}
            </span>
            <div className="rdf-grow">
              <SavedField
                aria-label={`Value of ${row.name}`}
                placeholder="Type a value"
                title={info.text}
                autoFocus={row.key === undefined}
                value={info.text}
                onSave={(text) => saveValue(row, info, text)}
              />
            </div>
            <div className="rdf-value-type">
              <ValueType
                name={row.name}
                info={info}
                rdf={rdf}
                onChoose={(type) => chooseType(row, info, type)}
              />
            </div>
            <RemoveButton
              label={`Remove property ${row.name}`}
              onClick={() => {
                if (row.key === undefined) {
                  dropPending(row.id);
                } else {
                  onDeleteProperty(row.key);
                }
                focusAdd();
              }}
            />
          </div>
        );
      })}
      {/* The search takes the place of the button, at the same height */}
      <div ref={add} className="rdf-add">
        {searching ? (
          renderSearch()
        ) : (
          <AddButton
            content="Add Datatype property"
            onClick={() => setSearching(true)}
          />
        )}
      </div>
    </Section>
  );
};
