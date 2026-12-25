import React, { useEffect, useRef, useState } from 'react';
import { Button } from 'semantic-ui-react';
import { xsdTypes } from '../model/rdf/literals';
import { EditOnlyButton } from './EditOnlyButton';

// What the parts of the panel of one class or individual share (UX-I12, UX-I13).
// Their look is in `styles.css`.

export const xsdGroups = [{ title: 'XSD datatypes', names: xsdTypes }];
export const noXsdMatch = 'No xsd: type matches.';

// A part with its heading and, in brackets on the same line, what it is
export const Section = ({ title, explanation, htmlFor, children }) => (
  <div data-own-keys className="rdf-section">
    {title ? (
      <div className="rdf-heading">
        <label htmlFor={htmlFor}>{title}</label>
        {explanation ? <span> ({explanation})</span> : null}
      </div>
    ) : null}
    {children}
  </div>
);

let isPointerDown = false;
if (typeof window !== 'undefined') {
  const set = (value) => () => (isPointerDown = value);
  window.addEventListener('pointerdown', set(true), true);
  window.addEventListener('pointerup', set(false), true);
  window.addEventListener('pointercancel', set(false), true);
}

// The message under a row. A field is saved at mouse down, so the message waits
// for the pointer to be released: it must not move what is about to be clicked.
export const RowError = ({ id, children }) => {
  const [shown, setShown] = useState(!isPointerDown);
  useEffect(() => {
    if (shown) {
      return undefined;
    }
    const show = () => setTimeout(() => setShown(true));
    window.addEventListener('pointerup', show, { once: true });
    return () => window.removeEventListener('pointerup', show);
  }, [shown]);
  return (
    <div id={id} className="rdf-error" hidden={!shown}>
      {children}
    </div>
  );
};

export const AddButton = ({ content, onClick }) => (
  <Button
    type="button"
    basic
    color="black"
    size="tiny"
    icon="plus"
    content={content}
    onClick={onClick}
  />
);

// With `viewModeActive` the button is for edit mode only
export const RemoveButton = ({ viewModeActive, label, ...rest }) => {
  const props = {
    type: 'button',
    basic: true,
    size: 'mini',
    icon: 'trash alternate outline',
    'aria-label': label,
    className: 'rdf-remove',
    ...rest,
  };
  return viewModeActive ? (
    <EditOnlyButton viewModeActive {...props} />
  ) : (
    <Button {...props} />
  );
};

let instances = 0;
export const newRowId = () => ++instances;

// A React key for each row that stays when the row is saved or renamed, so that
// a click that was begun before the save still reaches its control
export const useRowIds = () => {
  const ids = useRef(new Map()).current;
  return {
    idOf: (key) => {
      if (!ids.has(key)) {
        ids.set(key, newRowId());
      }
      return ids.get(key);
    },
    bind: (key, id) => ids.set(key, id),
    move: (oldKey, newKey) => {
      ids.set(newKey, ids.get(oldKey));
      ids.delete(oldKey);
    },
  };
};

// Gives the focus to the first match of a selector inside the returned ref, after
// the next rendering
export const useFocusRequest = () => {
  const root = useRef(null);
  const request = useRef(null);
  useEffect(() => {
    if (request.current) {
      const selector = request.current;
      request.current = null;
      // After a dropdown or a search has let go of the focus
      setTimeout(() => root.current?.querySelector(selector)?.focus());
    }
  });
  return [root, (selector) => (request.current = selector)];
};
