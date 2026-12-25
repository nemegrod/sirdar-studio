import { vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { Parser } from 'n3';
import reducer from '../../reducers';
import * as graphActions from '../../actions/graph';
import { redo, undo } from '../../actions/history';
import { gettingGraphSucceeded } from '../../actions/storage';
import { handlePaste, tryImport } from '../../actions/import';
import { handleCopy } from '../../actions/export';
import { clearSelection, toggleSelection } from '../../actions/selection';
import { getPresentGraph } from '../../selectors';
import { constructGraphFromFile } from '../../storage/constructGraphFromFile';
import { hiddenAbout, hiddenAsTurtle } from './hidden';
import { turtleForDiagram } from './turtle';

// Hidden content (FR-026(a), (d), (e), LLD 5.10), through the real reducers.
// Removing it, the deletion message and the Turtle of the dialog (FR-026(b),
// (c), (e)). All names are invented.

vi.mock('../../selectors', async (original) => ({
  ...(await original()),
  getVisualGraph: () => ({ boundingBox: () => null }),
}));

const EX = 'http://example.org/';
const FOAF = 'http://xmlns.com/foaf/0.1/';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const both = { ontology: true, assets: true };

const node = (id, caption, layer = 'ontology') => ({
  id,
  caption,
  layer,
  properties: {},
  position: { x: 0, y: 0 },
  labels: [],
  style: {},
});
const arrow = (id, fromId, type, toId) => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
  style: {},
});
const diagram = (nodes, relationships = [], hidden, rdf = {}) => ({
  notation: 'RDF',
  rdf: {
    baseIri: EX,
    prefixes: [{ prefix: 'foaf', namespace: FOAF }],
    objectProperties: [],
    followsClassStyle: true,
    nodeLabels: true,
    ...(hidden && { hidden }),
    ...rdf,
  },
  nodes,
  relationships,
  style: {},
});

const name = (value) => ({ name: value });
const ref = (id) => ({ node: id });
const blank = (label) => ({ blank: label });

// About Person: a restriction with a list in it. About anna: two literals and a
// mailbox. Two more statements point at Person and Company.
const aboutPerson = [
  [ref('n0'), name('rdfs:subClassOf'), blank('b1')],
  [blank('b1'), name('rdf:type'), name('owl:Restriction')],
  [blank('b1'), name('owl:onProperty'), name('worksFor')],
  [blank('b1'), name('owl:someValuesFrom'), blank('b2')],
  [blank('b2'), name('owl:unionOf'), blank('b3')],
  [blank('b3'), name('rdf:first'), ref('n1')],
  [blank('b3'), name('rdf:rest'), name('rdf:nil')],
];
const aboutAnna = [
  [ref('n2'), name('rdfs:comment'), { text: 'Анна "a"\\\n', language: 'ru' }],
  [ref('n2'), name('foaf:age'), { text: '7', datatype: name('xsd:integer') }],
  [ref('n2'), name('foaf:mbox'), { iri: 'mailto:anna@example.org' }],
];
const pointing = [
  [name('foaf:Document'), name('rdfs:seeAlso'), ref('n0')],
  [name('foaf:Document'), name('rdfs:seeAlso'), ref('n1')],
];
const hidden = () => [...aboutPerson, ...aboutAnna, ...pointing];
const zoo = () =>
  diagram(
    [node('n0', 'Person'), node('n1', 'Company'), node('n2', 'anna', 'assets')],
    [arrow('r0', 'n2', 'rdf:type', 'n0')],
    hidden()
  );

const store = (graph) => {
  const result = createStore(reducer, applyMiddleware(thunk));
  result.dispatch(gettingGraphSucceeded(constructGraphFromFile(graph).graph));
  return result;
};
const current = (s) => getPresentGraph(s.getState());
const snapshot = (s) => JSON.parse(JSON.stringify(current(s)));
const text = (s) => turtleForDiagram(current(s), both).text;
// Parsing throws if the text is not correct Turtle
const quads = (s) => new Parser().parse(text(s));
const has = (s, subject, predicate, object) =>
  quads(s).some(
    (q) =>
      q.subject.value === subject &&
      q.predicate.value === predicate &&
      (object === undefined || q.object.value === object)
  );

const entities = (nodeIds, relationshipIds = []) => ({
  entities: [
    ...nodeIds.map((id) => ({ entityType: 'node', id })),
    ...relationshipIds.map((id) => ({ entityType: 'relationship', id })),
  ],
});
const caption = (s, id, value) =>
  s.dispatch(graphActions.setNodeCaption(entities([id]), value));
const remove = (s, nodeIds, relationshipIds = []) =>
  s.dispatch(
    graphActions.deleteNodesAndRelationships(
      Object.fromEntries(nodeIds.map((id) => [id, true])),
      Object.fromEntries(relationshipIds.map((id) => [id, true]))
    )
  );
const paste = (into, data) =>
  into.dispatch(
    handlePaste({
      clipboardData: { types: ['text/plain'], getData: () => data },
    })
  );
const copy = (from, nodeIds, relationshipIds = []) => {
  let copied;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (value) => {
        copied = value;
        return Promise.resolve();
      },
    },
  });
  from.dispatch(clearSelection());
  from.dispatch(
    toggleSelection(entities(nodeIds, relationshipIds).entities, 'replace')
  );
  from.dispatch(handleCopy());
  return copied;
};

it('gives what is about a node, with the blank nodes that only that leads to', () => {
  const graph = current(store(zoo()));
  expect(hiddenAbout(graph, 'n0')).toEqual(aboutPerson);
  expect(hiddenAbout(graph, 'n2')).toEqual(aboutAnna);
  expect(hiddenAbout(graph, 'n1')).toEqual([]);
  expect(hiddenAbout(graph, null)).toEqual(hidden());
});

it('writes it as Turtle, with literals as they are', () => {
  const s = store(zoo());
  const comment = quads(s).find(
    (q) => q.predicate.value === RDFS + 'comment'
  ).object;
  expect(comment.value).toBe('Анна "a"\\\n');
  expect(comment.language).toBe('ru');
  expect(has(s, EX + 'anna', FOAF + 'mbox', 'mailto:anna@example.org')).toBe(
    true
  );
  expect(has(s, EX + 'Person', RDFS + 'subClassOf')).toBe(true);
});

it('keeps the data and gives the new IRIs after a rename, also through an empty caption', () => {
  const s = store(zoo());
  const before = text(s);
  const stored = current(s).rdf;
  for (const value of ['Perso', '', 'Company', 'Human']) {
    caption(s, 'n0', value);
    expect(current(s).rdf).toBe(stored);
    quads(s);
  }
  expect(has(s, EX + 'Human', RDFS + 'subClassOf')).toBe(true);
  expect(has(s, FOAF + 'Document', RDFS + 'seeAlso', EX + 'Human')).toBe(true);
  expect(text(s)).not.toContain('Person');
  caption(s, 'n0', 'Person');
  expect(text(s)).toBe(before);
});

it('gives the new IRIs after another base IRI and namespace', () => {
  const s = store(zoo());
  const before = text(s);
  s.dispatch(graphActions.setBaseIri('http://zoo.example.org/ns#'));
  s.dispatch(
    graphActions.setPrefix('foaf', 'foaf', 'http://people.example.org/')
  );
  expect(text(s)).toBe(
    before
      .replaceAll(EX, 'http://zoo.example.org/ns#')
      .replaceAll(FOAF, 'http://people.example.org/')
  );
  quads(s);
});

it('deletes what is about a deleted node, names it elsewhere, and brings all back with undo', () => {
  const s = store(zoo());
  const before = snapshot(s);
  remove(s, ['n0'], ['r0']);
  expect(current(s).rdf.hidden).toEqual([
    ...aboutAnna,
    [name('foaf:Document'), name('rdfs:seeAlso'), name('Person')],
    pointing[1],
  ]);
  expect(has(s, EX + 'Person', RDFS + 'subClassOf')).toBe(false);
  expect(has(s, FOAF + 'Document', RDFS + 'seeAlso', EX + 'Person')).toBe(true);
  s.dispatch(undo());
  expect(snapshot(s)).toEqual(before);
  s.dispatch(redo());
  s.dispatch(undo());
  expect(snapshot(s)).toEqual(before);
});

it('keeps the content when another node has the same IRI', () => {
  const graph = zoo();
  graph.nodes.push(node('n9', 'Person'));
  const s = store(graph);
  remove(s, ['n0'], ['r0']);
  expect(current(s).rdf.hidden).toHaveLength(hidden().length);
  expect(current(s).rdf.hidden[0][0]).toEqual(ref('n9'));
  expect(has(s, EX + 'Person', RDFS + 'subClassOf')).toBe(true);
});

it('follows the node that remains after a merge', () => {
  const s = store(zoo());
  s.dispatch({
    category: 'GRAPH',
    type: 'MERGE_NODES',
    mergeSpecs: [
      {
        survivingNodeId: 'n1',
        purgedNodeIds: ['n0'],
        position: { x: 0, y: 0 },
      },
    ],
  });
  expect(current(s).rdf.hidden[0][0]).toEqual(ref('n1'));
  expect(has(s, EX + 'Company', RDFS + 'subClassOf')).toBe(true);
  expect(text(s)).not.toContain(':Person');
});

it('copies nothing when a node is duplicated', () => {
  const s = store(zoo());
  const stored = current(s).rdf;
  const before = text(s);
  s.dispatch(
    graphActions.duplicateNodesAndRelationships(
      { n10: { oldNodeId: 'n0', position: { x: 50, y: 50 } } },
      {}
    )
  );
  expect(current(s).nodes).toHaveLength(4);
  expect(current(s).rdf).toBe(stored);
  expect(text(s)).toBe(before);
});

it.each([
  ['a part', ['n0'], []],
  ['the whole diagram', ['n0', 'n1', 'n2'], ['r0']],
])('changes nothing when %s is copied and pasted here', (_, ids, arrows) => {
  const s = store(zoo());
  const stored = current(s).rdf.hidden;
  const before = text(s);
  paste(s, copy(s, ids, arrows));
  expect(current(s).nodes).toHaveLength(3 + ids.length);
  expect(current(s).rdf.hidden).toEqual(stored);
  expect(text(s)).toBe(before);
});

it('copies what is about the selected nodes into another diagram, also a shared blank node', () => {
  const graph = zoo();
  graph.rdf.hidden.push([
    name('foaf:Agent'),
    name('rdfs:seeAlso'),
    blank('b2'),
  ]);
  const source = store(graph);
  const target = store(diagram([]));
  paste(target, copy(source, ['n0']));
  const person = current(target).nodes[0].id;
  // Company is not selected, so it is named
  expect(current(target).rdf.hidden).toEqual([
    [ref(person), ...aboutPerson[0].slice(1)],
    ...aboutPerson.slice(1, 5),
    [blank('b3'), name('rdf:first'), name('Company')],
    aboutPerson[6],
  ]);
  quads(target);
});

it('imports into an empty diagram all that the file has, and adds nothing the second time', () => {
  const source = store(zoo());
  const file = JSON.stringify(current(source));
  const s = store(diagram([]));
  expect(s.dispatch(tryImport(file, 100))).toEqual({});
  const stored = current(s).rdf.hidden;
  expect(stored).toHaveLength(hidden().length);
  expect(text(s)).toBe(text(source));
  s.dispatch(tryImport(file, 100));
  expect(current(s).rdf.hidden).toEqual(stored);
  expect(text(s)).toBe(text(source));
  s.dispatch(undo());
  s.dispatch(undo());
  expect(current(s).rdf.hidden).toBeUndefined();
});

it('gives an added blank node another label when its own is taken', () => {
  const s = store(
    diagram(
      [node('n0', 'Dog')],
      [],
      [
        [ref('n0'), name('rdfs:seeAlso'), blank('b1')],
        [blank('b1'), name('rdfs:comment'), { text: 'old' }],
      ]
    )
  );
  s.dispatch(tryImport(JSON.stringify(zoo()), 100));
  const labels = current(s).rdf.hidden.map(([subject]) => subject.blank);
  expect(labels.filter((label) => label === 'b1')).toHaveLength(1);
  expect(current(s).rdf.hidden).toHaveLength(2 + hidden().length);
  expect(quads(s).filter((q) => q.object.value === 'old')).toHaveLength(1);
});

it('treats a diagram with only hidden content as not empty', () => {
  const s = store(
    diagram([], [], [[name('Dog'), name('rdfs:comment'), { text: 'x' }]], {
      baseIri: 'http://kept.example.org/',
    })
  );
  s.dispatch(tryImport(JSON.stringify(zoo()), 100));
  expect(current(s).rdf.baseIri).toBe('http://kept.example.org/');
});

const past = (s) => s.getState().graph.past.length;
const notice = (s) => s.getState().hiddenContentNotice;
const select = (s, nodeIds) =>
  s.dispatch(toggleSelection(entities(nodeIds).entities, 'replace'));
const deleteSelected = (s, nodeIds) => {
  select(s, nodeIds);
  s.dispatch(graphActions.deleteSelection());
};

it.each([
  ['one node', 'n0', [...aboutAnna, ...pointing]],
  ['the whole diagram', null, []],
])(
  'removes what is shown for %s, in one undo step that is saved and exported',
  (_, nodeId, rest) => {
    const s = store(zoo());
    const before = snapshot(s);
    s.dispatch(graphActions.removeHiddenContent(nodeId));
    expect(current(s).rdf.hidden || []).toEqual(rest);
    expect(current(s).nodes).toBe(s.getState().graph.past[0].nodes);
    expect(past(s)).toBe(1);
    expect(has(s, EX + 'Person', RDFS + 'subClassOf')).toBe(false);
    expect(
      store(snapshot(s)).getState().graph.present.rdf.hidden || []
    ).toEqual(rest);
    s.dispatch(undo());
    expect(snapshot(s)).toEqual(before);
  }
);

it('adds no undo step when there is nothing to remove', () => {
  const s = store(zoo());
  s.dispatch(graphActions.removeHiddenContent('n1'));
  expect(past(s)).toBe(0);
});

it('leaves a shared blank node when the content of one node is removed', () => {
  const shared = [
    [ref('n0'), name('rdfs:seeAlso'), blank('b1')],
    [ref('n1'), name('rdfs:seeAlso'), blank('b1')],
    [blank('b1'), name('rdfs:comment'), { text: 'shared' }],
  ];
  const s = store(
    diagram([node('n0', 'Dog'), node('n1', 'Cat')], [], [...shared])
  );
  s.dispatch(graphActions.removeHiddenContent('n0'));
  expect(current(s).rdf.hidden).toEqual(shared.slice(1));
  expect(has(s, EX + 'Dog', RDFS + 'seeAlso')).toBe(false);
  expect(quads(s).filter((q) => q.object.value === 'shared')).toHaveLength(1);
});

it('gives the shown statements as Turtle with their prefixes', () => {
  const graph = current(store(zoo()));
  const parsed = (nodeId) => new Parser().parse(hiddenAsTurtle(graph, nodeId));
  expect(parsed('n2')).toHaveLength(aboutAnna.length);
  expect(parsed('n0')).toHaveLength(aboutPerson.length);
  expect(parsed(null)).toHaveLength(hidden().length);
  expect(hiddenAsTurtle(graph, 'n2')).toContain(`@prefix foaf: <${FOAF}>`);
});

it('announces the number deleted with nodes, and one undo brings both back', () => {
  const s = store(zoo());
  const before = snapshot(s);
  deleteSelected(s, ['n0', 'n2']);
  expect(notice(s)).toBe(aboutPerson.length + aboutAnna.length);
  expect(current(s).rdf.hidden).toHaveLength(pointing.length);
  expect(past(s)).toBe(1);
  s.dispatch(undo());
  expect(notice(s)).toBeNull();
  expect(snapshot(s)).toEqual(before);
});

it('keeps the message and the history at a deletion with nothing selected', () => {
  const s = store(zoo());
  deleteSelected(s, ['n0']);
  const graph = current(s);
  s.dispatch(clearSelection());
  s.dispatch(graphActions.deleteSelection());
  expect(notice(s)).toBe(aboutPerson.length);
  expect(past(s)).toBe(1);
  expect(current(s)).toBe(graph);
});

it.each([
  ['the next change', (s) => caption(s, 'n1', 'Firm')],
  ['closing it', (s) => s.dispatch({ type: 'CLOSE_HIDDEN_CONTENT_NOTICE' })],
  [
    'another diagram',
    (s) =>
      s.dispatch(gettingGraphSucceeded(constructGraphFromFile(zoo()).graph)),
  ],
])('ends the message at %s', (_, act) => {
  const s = store(zoo());
  deleteSelected(s, ['n0']);
  act(s);
  expect(notice(s)).toBeNull();
});

it('gives no message while another node has the IRI', () => {
  const graph = zoo();
  graph.nodes.push(node('n9', 'Person'));
  const s = store(graph);
  deleteSelected(s, ['n0']);
  expect(notice(s)).toBeNull();
  expect(current(s).rdf.hidden).toHaveLength(hidden().length);
});
