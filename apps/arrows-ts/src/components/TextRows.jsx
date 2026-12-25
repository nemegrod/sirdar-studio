import React, {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { isLanguageTag, joinText } from '../model/rdf/literals';
import { furtherLabels, labelsOf } from '../model/rdf/nodeNames';
import { freeKey, textValues } from '../model/rdf/nodeProperties';
import { LabelField, SavedField } from './NodeNameFields';
import {
  AddButton,
  newRowId,
  RemoveButton,
  RowError,
  Section,
  useFocusRequest,
  useRowIds,
} from './sectionParts';

const kinds = {
  'rdfs:label': {
    explanation: 'the readable name; the first one is shown on the canvas',
    word: 'label',
    add: 'Add Label',
    first: 'Name shown on the canvas',
    other: 'Label',
  },
  'rdfs:comment': {
    explanation: 'a description',
    word: 'comment',
    add: 'Add Comment',
    first: 'Comment',
    other: 'Comment',
  },
};

const isLanguageOrEmpty = (text) =>
  text.trim() === '' || isLanguageTag(text.trim());

// The labels or the comments of one class or individual (UX-I8). The label in
// `caption` is a row without a property key; every other row is a property. A
// row without a text is state of this component only.
export const TextRows = forwardRef(function TextRows(props, ref) {
  const { diagram, node, name, onSetProperty, onDeleteProperty } = props;
  const { onSetCaption, onSetLanguage, onRemoveFirstLabel } = props;
  const { rdf } = diagram;
  const kind = kinds[name];
  const isLabels = name === 'rdfs:label';
  const [blanks, setBlanks] = useState([]);
  // Language tags that wait for a text
  const [tags, setTags] = useState({});
  const [invalid, setInvalid] = useState({});
  const { idOf, bind } = useRowIds();
  const [root, focus] = useFocusRequest();
  const captionId = useRef(null);
  const placeholder = useRef(null);
  const order = useRef([]).current;

  const labels = isLabels ? labelsOf(node, rdf) : [];
  const further = isLabels ? furtherLabels(node, rdf) : [];
  const hasCaption = labels.length > further.length;
  if (hasCaption && captionId.current === null) {
    captionId.current = newRowId();
  }

  const rows = textValues(node, name, rdf).map((row) => ({
    ...row,
    id: idOf(row.key),
  }));
  const blank = (id) => ({ id, text: '', language: tags[id] ?? '' });
  if (captionId.current !== null) {
    const id = captionId.current;
    rows.unshift({
      id,
      isCaption: true,
      text: hasCaption ? labels[0].text : '',
      language: hasCaption
        ? node.language ?? ''
        : tags[id] ?? node.language ?? '',
    });
  }
  blanks.forEach(
    (id) => rows.some((row) => row.id === id) || rows.push(blank(id))
  );
  if (rows.length === 0) {
    placeholder.current ??= newRowId();
    rows.push(blank(placeholder.current));
  }
  // A row stays where it first stood, so that no click is lost
  rows.forEach(({ id, isCaption }) => {
    if (!order.includes(id)) {
      isCaption ? order.unshift(id) : order.push(id);
    }
  });
  rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  // Whether what is written in the row is the label in `caption`
  const isForCaption = (row, index) =>
    !!row.isCaption ||
    (isLabels &&
      !hasCaption &&
      captionId.current === null &&
      row.key === undefined &&
      (index === 0 || labels.length === 0));

  const setTag = (id, language) =>
    setTags((current) => ({ ...current, [id]: language }));
  const keepBlank = (id) =>
    setBlanks((current) => (current.includes(id) ? current : [...current, id]));
  const dropBlank = (id) =>
    setBlanks((current) => current.filter((other) => other !== id));

  const saveText = (row, forCaption, text) => {
    const isEmpty = text.trim() === '';
    if (forCaption) {
      captionId.current = row.id;
      dropBlank(row.id);
      const tag = hasCaption || isEmpty ? undefined : tags[row.id];
      onSetCaption(text, tag);
    } else if (row.key !== undefined) {
      if (isEmpty) {
        keepBlank(row.id);
        setTag(row.id, row.language);
        onDeleteProperty(row.key);
        return;
      }
      onSetProperty(row.key, joinText(text, row.language));
    } else if (!isEmpty) {
      const key = freeKey(node, name);
      bind(key, row.id);
      dropBlank(row.id);
      onSetProperty(key, joinText(text, row.language));
    }
    if (!isEmpty) {
      setTag(row.id, undefined);
    }
  };

  const saveLanguage = (row, language) => {
    if (row.key !== undefined) {
      onSetProperty(row.key, joinText(row.text, language));
    } else if (row.isCaption && hasCaption) {
      onSetLanguage(language);
    } else {
      setTag(row.id, language);
    }
  };

  const remove = (row, index) => {
    focus(
      `[data-index="${Math.min(
        index,
        Math.max(rows.length - 2, 0)
      )}"] [data-text]`
    );
    if (row.isCaption) {
      // The next label moves up, and its row takes the place of this one
      const [next] = further;
      captionId.current = next ? idOf(next.key) : null;
      if (next) {
        bind(next.key, newRowId());
      }
      onRemoveFirstLabel();
    } else {
      dropBlank(row.id);
      if (row.key !== undefined) {
        onDeleteProperty(row.key);
      }
    }
  };

  const add = () => {
    const id = newRowId();
    // With the rows that have no text yet, also the one that stands in for none
    const empty = rows.filter((row) => row.key === undefined && !row.isCaption);
    setBlanks((current) => [
      ...new Set([...current, ...empty.map((row) => row.id), id]),
    ]);
    focus(`[data-row="${id}"] [data-text]`);
  };

  useImperativeHandle(ref, () => ({
    // For a property search that chose the name of these rows
    addRow: () => {
      const empty = rows.find(
        (row) => row.key === undefined && row.text === ''
      );
      if (empty) {
        focus(null);
        setTimeout(() =>
          root.current
            ?.querySelector(`[data-row="${empty.id}"] [data-text]`)
            ?.focus()
        );
      } else {
        add();
      }
    },
  }));

  const renderText = (row, index, forCaption) => {
    const fieldProps = {
      'data-text': true,
      'aria-label': `${kind.word[0].toUpperCase()}${kind.word.slice(1)} ${
        index + 1
      }`,
      placeholder: index === 0 ? kind.first : kind.other,
      value: row.text,
      onSave: (text) => saveText(row, forCaption, text),
    };
    if (isLabels) {
      const Field = forCaption ? LabelField : SavedField;
      return <Field {...fieldProps} title={row.text} />;
    }
    return <SavedField as="textarea" rows={3} {...fieldProps} />;
  };

  const id = `${name}-${node.id}`;
  return (
    <Section title={name} explanation={kind.explanation}>
      <div ref={root}>
        {rows.map((row, index) => {
          const forCaption = isForCaption(row, index);
          const isOnlyAndEmpty =
            rows.length === 1 && row.key === undefined && row.text === '';
          const errorId = `${id}-${row.id}-error`;
          return (
            <div key={row.id} data-row={row.id} data-index={index}>
              <div className={isLabels ? 'rdf-row' : 'rdf-row rdf-comment'}>
                <div className="rdf-grow">
                  {renderText(row, index, forCaption)}
                </div>
                <div className="rdf-language">
                  <SavedField
                    aria-label={`Language of ${kind.word} ${index + 1}`}
                    aria-invalid={!!invalid[row.id]}
                    aria-describedby={invalid[row.id] ? errorId : undefined}
                    placeholder="en"
                    title={row.language}
                    value={row.language}
                    isValid={isLanguageOrEmpty}
                    onInvalid={(isInvalid) =>
                      setInvalid((current) =>
                        !!current[row.id] === isInvalid
                          ? current
                          : { ...current, [row.id]: isInvalid }
                      )
                    }
                    onSave={(text) => saveLanguage(row, text.trim())}
                  />
                </div>
                <RemoveButton
                  label={`Remove ${kind.word} ${index + 1}`}
                  title={isOnlyAndEmpty ? 'Nothing to remove' : undefined}
                  // Not `disabled`, so that the title shows
                  aria-disabled={isOnlyAndEmpty}
                  onClick={() => isOnlyAndEmpty || remove(row, index)}
                />
              </div>
              {invalid[row.id] ? (
                <RowError id={errorId}>
                  Use a language tag, such as en or sv-SE.
                </RowError>
              ) : null}
            </div>
          );
        })}
      </div>
      <AddButton content={kind.add} onClick={add} />
    </Section>
  );
});
