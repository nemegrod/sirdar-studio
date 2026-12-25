import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Dropdown } from 'semantic-ui-react';
import { ONTOLOGY } from '../model/rdf/layers';
import { classText } from '../model/rdf/nodeNames';
import {
  freeKey,
  otherClasses,
  rdfsLinks,
  superclasses,
} from '../model/rdf/nodeProperties';
import { editOnlyTitle } from './EditOnlyButton';
import { SavedField } from './NodeNameFields';
import { PredicateCombobox } from './PredicateCombobox';
import {
  newRowId,
  RemoveButton,
  Section,
  useFocusRequest,
  useRowIds,
} from './sectionParts';

const subClassOf = 'subClassOf';

// The `rdfs` rows of one class or individual (UX-I9). The last row is empty. A
// row without a value, and a class search without a choice, are not part of the
// diagram.
export const RdfsSection = forwardRef(function RdfsSection(props, ref) {
  const { diagram, node, viewModeActive } = props;
  const { onSetProperty, onDeleteProperty, onAddSuperclass, onRemoveTypes } =
    props;
  const [pending, setPending] = useState([]);
  const [last, setLast] = useState(() => ({ id: newRowId() }));
  const { idOf, bind } = useRowIds();
  const [root, focus] = useFocusRequest();
  const order = useRef([]).current;
  // The row in which each chosen superclass was chosen
  const chosen = useRef({}).current;
  const isClass = node.layer === ONTOLOGY;

  const focusValue = (id) => focus(`[data-row="${id}"] [data-value]`);
  const focusLast = () => focus('[data-last] .dropdown');
  const newLast = () => setLast({ id: newRowId() });

  useImperativeHandle(ref, () => ({
    addRow: (name) => {
      setLast((row) => ({ ...row, name: name.replace('rdfs:', '') }));
      focusValue(last.id);
    },
  }));

  const dropPending = (id) =>
    setPending((rows) => rows.filter((row) => row.id !== id));
  const keepPending = ({ id, name }) =>
    setPending((rows) => [
      ...rows.filter((row) => row.id !== id),
      { id, name },
    ]);
  // The last row is in use, so that another one follows it
  const use = (row) => {
    if (row.id === last.id) {
      keepPending(row);
      newLast();
    }
  };

  const rows = [
    ...rdfsLinks(node, diagram.rdf).map(({ key, name, value }) => ({
      id: idOf(key),
      name: name.replace('rdfs:', ''),
      key,
      value: String(value),
    })),
    ...(isClass ? superclasses(diagram, node.id) : []).map(
      ({ relationshipId, node: superclass }) => {
        const key = `arrow ${relationshipId}`;
        if (chosen[superclass.id]) {
          bind(key, chosen[superclass.id]);
          delete chosen[superclass.id];
        }
        return {
          id: idOf(key),
          name: subClassOf,
          relationshipId,
          superclass,
        };
      }
    ),
  ];
  rows.push(...pending.filter(({ id }) => !rows.some((row) => row.id === id)));
  // A row stays where it first stood until the node is selected again. If it
  // moved when saved, a click on a button below would be lost.
  rows.forEach(({ id }) => order.includes(id) || order.push(id));
  rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (!rows.some(({ id }) => id === last.id)) {
    rows.push({ ...last, isLast: true });
  }

  const save = (row, typed) => {
    const value = typed.trim();
    if (row.key !== undefined) {
      if (value === '') {
        keepPending(row);
        onDeleteProperty(row.key);
      } else {
        onSetProperty(row.key, value);
      }
    } else if (value !== '') {
      const key = freeKey(node, `rdfs:${row.name}`);
      bind(key, row.id);
      dropPending(row.id);
      if (row.id === last.id) {
        newLast();
      }
      onSetProperty(key, value);
    }
  };

  const remove = (row) => {
    if (row.relationshipId !== undefined) {
      onRemoveTypes({ [row.relationshipId]: true });
    } else if (row.key !== undefined) {
      onDeleteProperty(row.key);
    }
    dropPending(row.id);
    focusLast();
  };

  const choose = (row, name) => {
    if (row.id === last.id) {
      setLast({ ...last, name });
    } else {
      keepPending({ id: row.id, name });
    }
    focusValue(row.id);
  };

  const chooseClass = (row, classId) => {
    chosen[classId] = row.id;
    dropPending(row.id);
    if (row.id === last.id) {
      newLast();
    }
    onAddSuperclass(classId);
    focusLast();
  };

  const names = ['seeAlso', 'isDefinedBy', ...(isClass ? [subClassOf] : [])];
  const renderName = (row) => {
    if (row.key !== undefined || row.superclass) {
      return <span className="rdf-text">{row.name}</span>;
    }
    const label = row.isLast ? 'Add rdfs' : 'rdfs property';
    return (
      <Dropdown
        fluid
        selection
        selectOnBlur={false}
        selectOnNavigation={false}
        openOnFocus={false}
        aria-label={label}
        value={row.name ?? ''}
        {...(!row.name && { text: label })}
        options={names.map((name) => {
          const disabled = viewModeActive && name === subClassOf;
          return {
            key: name,
            value: name,
            text: name,
            disabled,
            title: disabled ? editOnlyTitle : undefined,
          };
        })}
        onChange={(event, { value }) => value && choose(row, value)}
      />
    );
  };

  const renderValue = (row, label) => {
    if (row.superclass) {
      const text = classText(row.superclass, diagram.rdf);
      return (
        <span className="rdf-text" title={text}>
          {text}
        </span>
      );
    }
    if (!row.name) {
      return (
        <input
          type="text"
          disabled
          aria-label="Value"
          title="Choose a property first"
        />
      );
    }
    if (row.name === subClassOf) {
      const entries = otherClasses(diagram, node.id);
      return (
        <PredicateCombobox
          floating
          openOnMount
          label="subClassOf class"
          placeholder="Search classes"
          groups={entries.length > 0 ? [{ entries }] : []}
          rdf={diagram.rdf}
          noMatchText="No class matches."
          emptyLine={
            entries.length === 0
              ? 'No other classes to choose. Draw one on the canvas.'
              : undefined
          }
          onChoose={(classId) => chooseClass(row, classId)}
        />
      );
    }
    return (
      <SavedField
        data-value
        aria-label={label}
        placeholder="IRI"
        title={row.value}
        value={row.value ?? ''}
        onInput={(event) => event.target.value && use(row)}
        onSave={(text) => save(row, text)}
      />
    );
  };

  const counts = {};
  rows.forEach(({ name }) => (counts[name] = (counts[name] || 0) + 1));
  const numbers = {};

  return (
    <Section>
      <div ref={root}>
        {rows.map((row) => {
          numbers[row.name] = (numbers[row.name] || 0) + 1;
          const label =
            counts[row.name] > 1
              ? `${row.name} ${numbers[row.name]}`
              : row.name;
          return (
            <div
              key={row.id}
              className="rdf-row"
              data-row={row.id}
              data-last={row.isLast ? true : undefined}
            >
              <div className="rdf-property">{renderName(row)}</div>
              <div className="rdf-grow">{renderValue(row, label)}</div>
              {row.isLast ? (
                <span className="rdf-remove" />
              ) : (
                <RemoveButton
                  viewModeActive={row.superclass ? viewModeActive : false}
                  label={
                    row.superclass
                      ? `Remove subClassOf ${classText(
                          row.superclass,
                          diagram.rdf
                        )}`
                      : `Remove ${label}`
                  }
                  onClick={() => remove(row)}
                />
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
});
