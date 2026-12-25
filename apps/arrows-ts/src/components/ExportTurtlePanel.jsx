import React, { useEffect, useMemo, useState } from 'react';
import { Form, Icon, Message, TextArea } from 'semantic-ui-react';
import { showLayers } from '../model/rdf/layers';
import { turtleForDiagram } from '../model/rdf/turtle';
import { warningText } from '../model/rdf/warnings';

const Warnings = ({ warnings }) =>
  warnings.length === 0 ? (
    <p>No warnings.</p>
  ) : (
    <Message warning>
      <Message.Header>
        {warnings.length === 1 ? '1 warning' : `${warnings.length} warnings`}
      </Message.Header>
      <ul
        className="list"
        aria-label="Warnings"
        tabIndex={0}
        style={{ maxHeight: 160, overflowY: 'auto' }}
      >
        {/* Two lines can be the same, so the text cannot be the key */}
        {warnings.map((warning, index) => (
          <li key={index}>{warningText(warning)}</li>
        ))}
      </ul>
    </Message>
  );

const useTurtleUrl = (text) => {
  const [url, setUrl] = useState();
  useEffect(() => {
    if (text === undefined) {
      return;
    }
    const newUrl = URL.createObjectURL(
      new Blob([text], { type: 'text/turtle' })
    );
    setUrl(newUrl);
    return () => URL.revokeObjectURL(newUrl);
  }, [text]);
  return url;
};

const ExportTurtlePanel = ({ graph, shownLayers, diagramName }) => {
  const turtle = useMemo(() => {
    try {
      return turtleForDiagram(graph, shownLayers);
    } catch (error) {
      console.error(error);
      return null;
    }
  }, [graph, shownLayers]);
  const url = useTurtleUrl(turtle?.text);

  if (!turtle) {
    return <Message negative>The Turtle text could not be created.</Message>;
  }

  return (
    <div data-own-keys>
      <a className="ui button" href={url} download={diagramName + '.ttl'}>
        <Icon name="download" />
        Download
      </a>
      <div style={{ margin: '1em 0' }}>
        <Warnings warnings={turtle.warnings} />
        {showLayers(graph, shownLayers).nodes.length === 0 && (
          <Message info>The shown layers have no nodes.</Message>
        )}
      </div>
      <Form>
        <TextArea
          readOnly
          aria-label="Turtle"
          style={{
            height: 500,
            fontFamily: 'monospace',
          }}
          value={turtle.text}
        />
      </Form>
    </div>
  );
};

export default ExportTurtlePanel;
