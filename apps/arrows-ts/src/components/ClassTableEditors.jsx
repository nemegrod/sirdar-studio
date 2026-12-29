import React from 'react';
import { CaptionEditor } from './CaptionEditor';
import { PropertyKeyEditor } from './PropertyKeyEditor';
import { PropertyValueEditor } from './PropertyValueEditor';

// The fields of a class drawn as a table: its name, and the name and range of
// each row (UX-T5). Rows are added and removed in the panel only.
export const ClassTableEditors = ({
  visualNode,
  selection,
  onSetNodeCaption,
  onSetPropertyKey,
  onSetPropertyValue,
  onKeyDown,
}) => {
  const { name, rows } = visualNode.background.fields;
  return (
    <>
      <CaptionEditor
        visualNode={visualNode}
        component={name}
        fieldStyle={name.fieldStyle}
        onSetNodeCaption={(caption) => onSetNodeCaption(selection, caption)}
        onKeyDown={onKeyDown}
      />
      {rows.map(({ key, value, keyStyle, valueStyle }, index) => (
        <React.Fragment key={index}>
          <PropertyKeyEditor
            text={key}
            font={keyStyle}
            fieldStyle={keyStyle}
            onSetPropertyKey={(newKey) =>
              onSetPropertyKey(selection, key, newKey)
            }
            onKeyDown={onKeyDown}
          />
          <PropertyValueEditor
            text={value}
            font={valueStyle}
            fieldStyle={valueStyle}
            onSetPropertyValue={(newValue) =>
              onSetPropertyValue(selection, key, newValue)
            }
            onKeyDown={onKeyDown}
          />
        </React.Fragment>
      ))}
    </>
  );
};
