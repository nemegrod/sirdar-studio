import { createStore } from 'redux';
import { ActionCreators } from 'redux-undo';
import {
  removeFirstLabel,
  removeProperty,
  setLabelLanguage,
  setNodeCaption,
  setNodeIri,
} from '../../actions/graph';
import graphReducer from '../../reducers/graph';
import VisualNode from '../../graphics/VisualNode';
import { emptyGraph, newGraph } from '../Graph';
import { Point } from '../Point';
import {
  canvasText,
  classText,
  isEmptyDiagram,
  isUntouched,
  iriText,
  labelOf,
  labelsOf,
  nodeItem,
  nodeToIri,
  panelIriText,
  readPanelIri,
  withCanvasTexts,
} from './nodeNames';

// Label, IRI and canvas text of a node in RDF (FR-033, LLD 5.13)

const EX = 'http://example.org/';
const rdf = {
  ...emptyGraph('RDF').rdf,
  prefixes: [{ prefix: 'ex', namespace: 'http://ex.org/' }],
};
const node = (fields) => ({
  id: 'n0',
  position: new Point(0, 0),
  caption: '',
  labels: [],
  properties: {},
  style: {},
  layer: 'ontology',
  ...fields,
});

it.each([
  [{ caption: 'Alice Smith' }, 'Alice Smith', 'Alice_Smith', 'Alice Smith'],
  [{ caption: 'Person' }, 'Person', 'Person', 'Person'],
  [{ caption: 'ex:Person' }, '', 'ex:Person', 'ex:Person'],
  [{ caption: EX + 'Person' }, '', 'Person', 'Person'],
  [{ caption: 'ex:Person', iri: 'Human' }, 'ex:Person', 'Human', 'ex:Person'],
  [{ caption: '', iri: 'ex:Person' }, '', 'ex:Person', 'ex:Person'],
  [{ caption: 'Person', nameOnly: true }, '', 'Person', 'Person'],
  [{ properties: { 'rdfs:label': '"Hund"@sv' } }, 'Hund', 'Hund', 'Hund'],
  [{ caption: ' ' }, '', '', ''],
])('gives %o its label, IRI and canvas text', (fields, label, iri, text) => {
  expect(labelOf(node(fields), rdf)).toBe(label);
  expect(iriText(node(fields), rdf)).toBe(iri);
  expect(canvasText(node(fields), rdf)).toBe(text);
  expect(nodeItem(node(fields), rdf)).toEqual({
    id: 'n0',
    kind: 'class',
    text,
  });
});

const baseAsPrefix = {
  ...rdf,
  prefixes: [...rdf.prefixes, { prefix: 'zoo', namespace: EX }],
};

it.each([
  [{ caption: 'Alice Smith' }, ':Alice_Smith', 'zoo:Alice_Smith'],
  [{ caption: 'ex:Person' }, 'ex:Person'],
  [{ caption: EX + 'Person' }, ':Person', 'zoo:Person'],
  [{ caption: 'ex:Person', iri: 'Human' }, ':Human', 'zoo:Human'],
  [{ iri: 'http://a.org/x' }, 'http://a.org/x'],
  // A stored name keeps its IRI
  [{ iri: ':X' }, EX + '%3AX'],
  [{ iri: 'foo:X' }, EX + 'foo%3AX'],
  [{}, ''],
])(
  'shows the IRI of %o in the panel with a prefix or in full (FR-033(b))',
  (fields, text, withPrefix = text) => {
    expect(panelIriText(node(fields), rdf)).toBe(text);
    expect(panelIriText(node(fields), baseAsPrefix)).toBe(withPrefix);
  }
);

it.each([
  [' :X ', 'X', EX + 'X'],
  ['X', 'X', EX + 'X'],
  ['ex:X', 'ex:X', 'http://ex.org/X'],
  [':ex:X', EX + 'ex%3AX', EX + 'ex%3AX'],
  [':', '', EX + 'n0'],
  [' ', '', EX + 'n0'],
])('reads %o in the IRI field', (text, name, iri) => {
  expect(readPanelIri(text, rdf)).toEqual({ name });
  expect(nodeToIri(node(name && { iri: name }), rdf)).toBe(iri);
});

it('refuses an unknown prefix in the IRI field, and names a class with its IRI', () => {
  expect(readPanelIri('foo:X', rdf)).toEqual({ unknownPrefix: 'foo' });
  expect(classText(node({ caption: 'Big cat' }), rdf)).toBe(
    'Big cat (:Big_cat)'
  );
  expect(classText(node({ iri: 'ex:Cat' }), rdf)).toBe('ex:Cat');
  expect(classText(node(), rdf)).toBe('(unnamed class n0)');
});

const open = (fields = {}) => {
  const graph = { ...emptyGraph('RDF'), rdf, nodes: [node(fields)] };
  return createStore(graphReducer, {
    past: [],
    present: graph,
    future: [],
    // Without it, redux-undo does not count the first action as a step
    _latestUnfiltered: graph,
  });
};
const present = (store) => store.getState().present.nodes[0];
const selection = { entities: [{ entityType: 'node', id: 'n0' }] };
const write = (store, text) => store.dispatch(setNodeCaption(selection, text));
const writeLetters = (store, text) =>
  [...text].forEach((_, i) => write(store, text.slice(0, i + 1)));

it.each([
  ['http://a.org/x', '', 'http://a.org/x'],
  ['ex:Person', '', 'http://ex.org/Person'],
  ['Alice Smith', 'Alice Smith', EX + 'Alice_Smith'],
])('gives %s the same letter by letter as at once', (text, label, iri) => {
  const store = open();
  writeLetters(store, text);
  const atOnce = open();
  write(atOnce, text);
  expect(present(store)).toEqual(present(atOnce));
  expect(present(store)).not.toHaveProperty('iri');
  expect(labelOf(present(store), rdf)).toBe(label);
  expect(nodeToIri(present(store), rdf)).toBe(iri);
});

it('keeps a fixed IRI when the label changes, and follows the label again when it is emptied', () => {
  const store = open({ caption: 'Person', nameOnly: true });
  write(store, 'Human being');
  expect(present(store)).toEqual(node({ caption: 'Human being' }));

  store.dispatch(setNodeIri('n0', ' ex:Human '));
  store.dispatch(setLabelLanguage('n0', 'en'));
  write(store, 'ex:Man');
  expect(present(store)).toEqual(
    node({ caption: 'ex:Man', iri: 'ex:Human', language: 'en' })
  );
  expect(labelOf(present(store), rdf)).toBe('ex:Man');

  write(store, 'Mankind');
  store.dispatch(setNodeIri('n0', ' '));
  store.dispatch(setLabelLanguage('n0', ''));
  expect(present(store)).toEqual(node({ caption: 'Mankind' }));
  expect(nodeToIri(present(store), rdf)).toBe(EX + 'Mankind');
});

it('does not make a name into a label when its IRI is changed', () => {
  const store = open({ caption: 'Person', nameOnly: true });
  store.dispatch(setNodeIri('n0', 'Human'));
  expect(present(store)).toEqual(node({ iri: 'Human' }));
});

describe('a node with several labels', () => {
  const labels = (store) => labelsOf(present(store), rdf);
  const two = {
    caption: 'Dog',
    language: 'en',
    properties: { 'rdfs:label': '"Hund"@sv', 'rdfs:label ': 'Chien' },
  };

  it('moves the next label up when the first is removed, in one undo step', () => {
    const store = open(two);
    store.dispatch(removeFirstLabel('n0'));
    expect(present(store)).toEqual(
      node({
        caption: 'Hund',
        language: 'sv',
        properties: { 'rdfs:label ': 'Chien' },
      })
    );
    expect(nodeToIri(present(store), rdf)).toBe(EX + 'Hund');
    store.dispatch(ActionCreators.undo());
    expect(present(store)).toEqual(node(two));

    // A fixed IRI stays
    store.dispatch(setNodeIri('n0', 'ex:D'));
    store.dispatch(removeFirstLabel('n0'));
    store.dispatch(removeFirstLabel('n0'));
    expect(present(store)).toEqual(node({ caption: 'Chien', iri: 'ex:D' }));
    store.dispatch(removeFirstLabel('n0'));
    expect(present(store)).toEqual(node({ iri: 'ex:D' }));
  });

  it('moves nothing when the first is emptied and written again (DES-053)', () => {
    const store = open(two);
    write(store, '');
    expect(present(store)).toEqual(node({ ...two, caption: '' }));
    expect(canvasText(present(store), rdf)).toBe('Hund');
    expect(nodeToIri(present(store), rdf)).toBe(EX + 'Hund');
    write(store, 'C');
    write(store, 'Cat');
    expect(present(store)).toEqual(node({ ...two, caption: 'Cat' }));
  });

  it('takes a text that looks like a name as its first label (FR-033(c))', () => {
    const store = open({ properties: { 'rdfs:label': 'Hund' } });
    writeLetters(store, 'ex:Dog');
    expect(labels(store)).toEqual([{ text: 'ex:Dog' }, { text: 'Hund' }]);
    expect(nodeToIri(present(store), rdf)).toBe('http://ex.org/Dog');
    // Emptying the IRI field does not lose the label
    store.dispatch(setNodeIri('n0', ''));
    expect(labels(store)[0]).toEqual({ text: 'ex:Dog' });

    // The IRI follows the next text
    write(store, 'Dog');
    expect(present(store)).not.toHaveProperty('iri');
    write(store, 'ex:Dog');
    store.dispatch(removeProperty(selection, 'rdfs:label'));
    expect(labels(store)).toEqual([{ text: 'ex:Dog' }]);
  });

  it('keeps a label that looks like a name when it moves up', () => {
    const store = open({ ...two, properties: { 'rdfs:label': 'ex:Hund' } });
    store.dispatch(removeFirstLabel('n0'));
    expect(labels(store)).toEqual([{ text: 'ex:Hund' }]);
    expect(nodeToIri(present(store), rdf)).toBe('http://ex.org/Hund');
  });

  it('saves a language with the text that it waited for', () => {
    const store = open();
    store.dispatch(setNodeCaption(selection, 'Hund', 'sv'));
    expect(labels(store)).toEqual([{ text: 'Hund', language: 'sv' }]);
    store.dispatch(ActionCreators.undo());
    expect(present(store)).toEqual(node());
  });

  it('draws no label as a property, and keeps a comment', () => {
    const properties = { ...two.properties, 'rdfs:label  ': '' };
    const [drawn] = withCanvasTexts({
      rdf,
      nodes: [
        node({ ...two, properties: { ...properties, 'rdfs:comment': 'x' } }),
      ],
    }).nodes;
    expect(drawn).toEqual(
      node({ ...two, properties: { 'rdfs:comment': 'x' } })
    );
  });
});

describe('the text that is drawn', () => {
  const measure = { measureText: (text) => ({ width: text.length }) };
  const captionOf = (fields, editing) => {
    const graph = withCanvasTexts({
      ...emptyGraph('RDF'),
      rdf,
      nodes: [node(fields)],
    });
    const { caption } = new VisualNode(
      graph.nodes[0],
      graph,
      true,
      editing,
      measure,
      {}
    );
    return caption?.layout.lines.join(' ');
  };

  it('is the canvas text, and what the user wrote while the node is edited', () => {
    const written = { caption: EX + 'Person', properties: { a: 'b' } };
    expect(captionOf(written, false)).toBe('Person');
    expect(captionOf(written, true)).toBe(EX + 'Person');
    // A label can be written on a node that has only an IRI
    expect(captionOf({ iri: 'ex:Person' }, false)).toBe('ex:Person');
    expect(captionOf({ iri: 'ex:Person' }, true)).toBe('');
  });

  it('keeps the reference of a node whose text is its caption', () => {
    const graph = { rdf, nodes: [node({ caption: 'Person' })] };
    expect(withCanvasTexts(graph)).toBe(graph);
  });
});

it('counts the individual of a new diagram as nothing until something is on it (FR-037(e))', () => {
  const graph = newGraph('RDF');
  const [first] = graph.nodes;
  const withNode = (fields) => ({ ...graph, nodes: [{ ...first, ...fields }] });
  expect(isUntouched(withNode({ position: new Point(5, 5) }))).toBe(true);
  // Left from a label that was emptied
  expect(isUntouched(withNode({ language: 'en' }))).toBe(true);
  expect(isEmptyDiagram(graph)).toBe(true);
  expect(isEmptyDiagram(emptyGraph('RDF'))).toBe(true);
  [
    { caption: 'x' },
    { iri: 'x' },
    { properties: { '': '' } },
    { style: { radius: 60 } },
    { layer: 'ontology' },
  ].forEach((fields) => expect(isUntouched(withNode(fields))).toBe(false));
  const hidden = [[{ name: 'a' }, { name: 'b' }, { name: 'c' }]];
  expect(isEmptyDiagram({ ...graph, rdf: { ...graph.rdf, hidden } })).toBe(
    false
  );
});
