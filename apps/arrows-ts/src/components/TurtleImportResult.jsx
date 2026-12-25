// What the import dialog shows in place of its form: the question before a large
// Turtle import (UX-M4) and the summary after one (UX-M5)
import React from 'react';
import { Button, Message, Modal } from 'semantic-ui-react';
import {
  askAboveArrows,
  askAboveNodes,
  maxPropertyArrows,
  numberText,
} from '../model/rdf/turtleText';
import { warningText } from '../model/rdf/warnings';

const count = (number, one, many) =>
  `${numberText(number)} ${number === 1 ? one : many}`;

const hiddenText = (hidden) =>
  hidden === 1
    ? '1 statement is kept as hidden content, since the drawing cannot express it. It is written back on Turtle export. To read or remove it, clear the selection and use “Hidden content” in the right-hand panel.'
    : `${numberText(
        hidden
      )} statements are kept as hidden content, since the drawing cannot express them. Examples are restrictions, lists and further values of a property. They are written back on Turtle export. To read or remove them, clear the selection and use “Hidden content” in the right-hand panel.`;

const Question = ({
  question: { newNodes, newArrows },
  fromCanvas,
  onConfirm,
  onDecline,
}) => (
  <>
    <Modal.Header>Import</Modal.Header>
    <Modal.Content>
      <Message warning visible role="alert">
        <p>
          This import adds {count(newNodes, 'new node', 'new nodes')} and{' '}
          {count(newArrows, 'new arrow', 'new arrows')}. The app asks above{' '}
          {numberText(askAboveNodes)} nodes or {numberText(askAboveArrows)}{' '}
          arrows. Nothing has changed yet.
        </p>
      </Message>
    </Modal.Content>
    <Modal.Actions>
      <Button
        key="decline"
        autoFocus
        onClick={onDecline}
        content={fromCanvas ? 'Cancel' : 'Back'}
      />
      <Button key="confirm" primary onClick={onConfirm} content="Import" />
    </Modal.Actions>
  </>
);

const Added = ({
  summary: {
    classes,
    individuals,
    arrows,
    hidden,
    arrowLimitReached,
    warnings,
    renamedPrefixes,
  },
}) => (
  <>
    <p>
      Added: {count(classes, 'class', 'classes')},{' '}
      {count(individuals, 'individual', 'individuals')},{' '}
      {count(arrows, 'arrow', 'arrows')}.
    </p>
    {hidden > 0 && <p>{hiddenText(hidden)}</p>}
    {arrowLimitReached && (
      <p>
        Some of the hidden statements are domains and ranges that could have
        been drawn: one import draws at most {numberText(maxPropertyArrows)}{' '}
        arrows from domains and ranges.
      </p>
    )}
    {warnings.length > 0 && (
      <Message warning visible>
        <Message.Header>
          {count(warnings.length, 'warning', 'warnings')}
        </Message.Header>
        <ul style={{ maxHeight: 200, overflowY: 'auto' }}>
          {warnings.map((warning, index) => (
            <li key={index}>{warningText(warning)}</li>
          ))}
        </ul>
      </Message>
    )}
    {renamedPrefixes.map(({ prefix, name }) => (
      <p key={prefix} style={{ margin: 0 }}>
        {prefix
          ? `The file's prefix “${prefix}” is “${name}” here.`
          : `The file's empty prefix is “${name}” here.`}
      </p>
    ))}
  </>
);

const Summary = ({ summary, onDone }) => (
  <>
    <Modal.Header>Import finished</Modal.Header>
    <Modal.Content scrolling>
      {summary.nothingNew ? (
        <p>The file had nothing new. The diagram is unchanged.</p>
      ) : (
        <Added summary={summary} />
      )}
    </Modal.Content>
    <Modal.Actions>
      <Button key="done" autoFocus onClick={onDone} content="Done" />
    </Modal.Actions>
  </>
);

const TurtleImportResult = ({
  result: { question, summary, fromCanvas },
  onConfirm,
  onDecline,
  onDone,
}) =>
  question ? (
    <Question
      question={question}
      fromCanvas={fromCanvas}
      onConfirm={onConfirm}
      onDecline={onDecline}
    />
  ) : (
    <Summary summary={summary} onDone={onDone} />
  );

export default TurtleImportResult;
