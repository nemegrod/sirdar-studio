import { vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { Parser } from 'n3';
import reducer from '../../reducers';
import * as graphActions from '../../actions/graph';
import { undo } from '../../actions/history';
import { gettingGraphSucceeded } from '../../actions/storage';
import { handlePaste, tryImport } from '../../actions/import';
import { handleCopy } from '../../actions/export';
import { clearSelection, toggleSelection } from '../../actions/selection';
import { getPresentGraph } from '../../selectors';
import { constructGraphFromFile } from '../../storage/constructGraphFromFile';
import { turtleForDiagram } from './turtle';
import { warningText } from './warnings';

// Separate domain and range statements (FR-023, FR-019(d), LLD 5.10), through
// the real reducers. All names are invented.

vi.mock('../../selectors', async (original) => ({
  ...(await original()),
  getVisualGraph: () => ({ boundingBox: () => null }),
}));

const EX = 'http://example.org/';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const both = { ontology: true, assets: true };

const node = (id, caption, properties = {}) => ({
  id,
  caption,
  layer: 'ontology',
  properties,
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
const diagram = (nodes, relationships = [], rdf = {}) => ({
  notation: 'RDF',
  rdf: {
    baseIri: EX,
    prefixes: [],
    objectProperties: [],
    followsClassStyle: true,
    nodeLabels: true,
    ...rdf,
  },
  nodes,
  relationships,
  style: {},
});
// Statements that each list node ids
const ofNodes = (...statements) =>
  statements.map((ids) => ids.map((id) => ({ node: id })));
const entry = (property, side, statements) => ({
  property,
  side,
  statements,
});

const store = (graph) => {
  const result = createStore(reducer, applyMiddleware(thunk));
  result.dispatch(gettingGraphSucceeded(constructGraphFromFile(graph).graph));
  return result;
};
const current = (s) => getPresentGraph(s.getState());
const json = (s) => JSON.stringify(current(s));
const reload = (s) => store(JSON.parse(json(s)));
const emptyStore = () => store(diagram([]));

const exported = (s) => turtleForDiagram(current(s), both);
const warnings = (s) => exported(s).warnings.map(warningText);

const short = (iri) => iri.replace(EX, '').replace(XSD, 'xsd:');

// The `rdfs:domain` or `rdfs:range` statements of a property in the exported
// text, sorted. A union is "A or B".
const stated = (s, property, side) => {
  const quads = new Parser().parse(exported(s).text);
  const one = (subject, predicate) =>
    quads.find(
      (q) => q.subject.equals(subject) && q.predicate.value === predicate
    )?.object;
  const members = (list) =>
    list.value === RDF + 'nil'
      ? []
      : [
          short(one(list, RDF + 'first').value),
          ...members(one(list, RDF + 'rest')),
        ];
  return quads
    .filter(
      (q) =>
        q.subject.value === EX + property && q.predicate.value === RDFS + side
    )
    .map(({ object }) =>
      object.termType === 'BlankNode'
        ? members(one(object, OWL + 'unionOf'))
            .sort()
            .join(' or ')
        : short(object.value)
    )
    .sort();
};
const domains = (s, property = 'worksFor') => stated(s, property, 'domain');
const ranges = (s, property = 'worksFor') => stated(s, property, 'range');

const entities = (nodeIds, relationshipIds = []) => ({
  entities: [
    ...nodeIds.map((id) => ({ entityType: 'node', id })),
    ...relationshipIds.map((id) => ({ entityType: 'relationship', id })),
  ],
});
const caption = (s, id, text) =>
  s.dispatch(graphActions.setNodeCaption(entities([id]), text));
const predicate = (s, id, text) =>
  s.dispatch(graphActions.setRelationshipType(entities([], [id]), text));
const renameKey = (s, id, from, to) =>
  s.dispatch(graphActions.renameProperty(entities([id]), from, to));
const remove = (s, nodeIds, relationshipIds = []) =>
  s.dispatch(
    graphActions.deleteNodesAndRelationships(
      Object.fromEntries(nodeIds.map((id) => [id, true])),
      Object.fromEntries(relationshipIds.map((id) => [id, true]))
    )
  );
const merge = (s, survivingNodeId, ...purgedNodeIds) =>
  s.dispatch({
    category: 'GRAPH',
    type: 'MERGE_NODES',
    mergeSpecs: [{ survivingNodeId, purgedNodeIds, position: { x: 0, y: 0 } }],
  });
const draw = (s, fromId, type, toId, id) => {
  s.dispatch({
    category: 'GRAPH',
    type: 'CONNECT_NODES',
    newRelationshipIds: [id],
    sourceNodeIds: [fromId],
    targetNodeIds: [toId],
  });
  predicate(s, id, type);
};
const importJson = (s, text) =>
  expect(s.dispatch(tryImport(text, 100))).toEqual({});

const copyPaste = (from, nodeIds, relationshipIds, into = from) => {
  let copied;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text) => {
        copied = text;
        return Promise.resolve();
      },
    },
  });
  from.dispatch(clearSelection());
  from.dispatch(
    toggleSelection(entities(nodeIds, relationshipIds).entities, 'replace')
  );
  from.dispatch(handleCopy());
  into.dispatch(
    handlePaste({
      clipboardData: { types: ['text/plain'], getData: () => copied },
    })
  );
};

// Imported: the domains Person and Employee, the ranges Company and Agency.
// User is drawn by hand.
const work = () =>
  diagram(
    [
      node('p', 'Person'),
      node('e', 'Employee'),
      node('u', 'User'),
      node('c', 'Company'),
      node('a', 'Agency'),
    ],
    [
      arrow('r0', 'p', 'worksFor', 'c'),
      arrow('r1', 'e', 'worksFor', 'c'),
      arrow('r2', 'u', 'worksFor', 'c'),
      arrow('r3', 'p', 'worksFor', 'a'),
    ],
    {
      domainRange: [
        entry('worksFor', 'domain', ofNodes(['p'], ['e'])),
        entry('worksFor', 'range', ofNodes(['c'], ['a'])),
      ],
    }
  );
// The same for a datatype property: `age` on three classes
const keys = () =>
  diagram(
    [
      node('p', 'Person', { age: 'xsd:integer' }),
      node('e', 'Employee', { age: 'xsd:string' }),
      node('u', 'User', { age: 'xsd:date' }),
    ],
    [],
    {
      domainRange: [
        entry('age', 'domain', ofNodes(['p'], ['e'])),
        entry('age', 'range', [
          [{ name: 'xsd:integer' }],
          [{ name: 'xsd:string' }],
        ]),
      ],
    }
  );

describe('separate statements in the export', () => {
  it('writes each imported one by itself, with the arrows of the user in the first', () => {
    const s = store(work());
    expect(domains(s)).toEqual(['Employee', 'Person or User']);
    expect(ranges(s)).toEqual(['Agency', 'Company']);
    expect(warnings(s)).toEqual([
      '“worksFor”: the domains disagree: Person or User; Employee. Each is exported separately, so all of them apply.',
      '“worksFor”: the ranges disagree: Company; Agency. Each is exported separately, so all of them apply.',
    ]);
  });

  it('keeps a union where only one side was imported', () => {
    const graph = work();
    graph.rdf.domainRange.pop();
    const s = store(graph);
    expect(domains(s)).toEqual(['Employee', 'Person or User']);
    expect(ranges(s)).toEqual(['Agency or Company']);
    expect(warnings(s)).toHaveLength(1);
  });

  it('removes the class of a deleted arrow only when no other arrow shows it', () => {
    const s = store(work());
    remove(s, [], ['r0']);
    expect(domains(s)).toEqual(['Employee', 'Person or User']);
    expect(ranges(s)).toEqual(['Agency', 'Company']);
    remove(s, [], ['r3']);
    // Person's statement is gone, so the first one left takes the drawn User
    expect(domains(s)).toEqual(['Employee or User']);
    expect(ranges(s)).toEqual(['Company']);
    // The statement that lost all its classes is gone, also from the diagram
    expect(current(s).rdf.domainRange.map((e) => e.statements)).toEqual([
      ofNodes(['e']),
      ofNodes(['c']),
    ]);
    s.dispatch(undo());
    s.dispatch(undo());
    expect(current(s).rdf.domainRange).toEqual(work().rdf.domainRange);
  });

  it('keeps datatype ranges apart, and warns about them', () => {
    const s = store(keys());
    expect(domains(s, 'age')).toEqual(['Employee', 'Person or User']);
    // xsd:date is drawn on User and named by no statement
    expect(ranges(s, 'age')).toEqual(['xsd:date or xsd:integer', 'xsd:string']);
    expect(warnings(s)).toContain(
      '“age”: the ranges disagree: xsd:integer or xsd:date; xsd:string. Each is exported separately, so all of them apply.'
    );
  });

  it('exports a hidden range that disagrees with the value on a class, and warns', () => {
    const s = store(
      diagram([node('p', 'Person', { age: 'xsd:integer' })], [], {
        hidden: [
          [{ name: 'age' }, { name: 'rdfs:range' }, { name: 'xsd:string' }],
        ],
      })
    );
    expect(ranges(s, 'age')).toEqual(['xsd:integer', 'xsd:string']);
    expect(warnings(s)).toEqual([
      '“Person”: the ranges of “age” disagree: xsd:integer is drawn and xsd:string is hidden. Both are exported.',
    ]);
  });
});

// Story 24: a domain in hidden content counts as a disagreement (LLD 5.10)
describe('a hidden domain beside a drawn one', () => {
  const drawnFrom = (...from) =>
    diagram(
      [node('a', 'A'), node('c', 'C'), node('t', 'T')],
      from.map((id, i) => arrow('r' + i, id, 'p', 't')),
      {
        hidden: [[{ name: 'p' }, { name: 'rdfs:domain' }, { node: 'a' }]],
      }
    );

  it('gives a warning when the drawn domain is another one', () => {
    const s = store(drawnFrom('a', 'c'));
    expect(domains(s, 'p')).toEqual(['A', 'A or C']);
    expect(warnings(s)).toEqual([
      '“p”: the domains disagree: A or C; A. Each is exported separately, so all of them apply.',
    ]);
  });

  it('gives none when the hidden one equals the only drawn one', () => {
    const s = store(drawnFrom('a'));
    expect(domains(s, 'p')).toEqual(['A']);
    expect(warnings(s)).toEqual([]);
  });
});

describe('a name that is changed and typed back', () => {
  it('gives the same export for a property key, also after other edits and a reload', () => {
    let s = store(keys());
    const before = exported(s);
    let from = 'age';
    for (const to of ['ag', 'a', '', 'ag']) {
      renameKey(s, 'p', from, to);
      from = to;
      expect(domains(s, 'age').join()).not.toContain('Person');
    }
    s = reload(s);
    caption(s, 'u', 'Use');
    s = reload(s);
    caption(s, 'u', 'User');
    renameKey(s, 'p', from, 'age');
    expect(exported(s)).toEqual(before);
  });

  it('gives the same export for a datatype in a value', () => {
    let s = store(keys());
    const before = exported(s);
    for (const value of ['xsd:strin', 'xsd:', '']) {
      s.dispatch(graphActions.setProperty(entities(['e']), 'age', value));
      expect(ranges(s, 'age')).not.toContain('xsd:string');
    }
    s = reload(s);
    s.dispatch(graphActions.setProperty(entities(['e']), 'age', 'xsd:string'));
    expect(exported(s)).toEqual(before);
  });

  it('gives the same export for a predicate', () => {
    let s = store(work());
    const before = exported(s);
    predicate(s, 'r1', 'likes');
    expect(domains(s)).toEqual(['Person or User']);
    s = reload(s);
    caption(s, 'c', 'Firm');
    caption(s, 'c', 'Company');
    predicate(s, 'r1', 'worksFor');
    expect(exported(s)).toEqual(before);
  });
});

describe('removing a property and merging nodes', () => {
  it('takes the class of a removed property out, and keeps one whose key is changed', () => {
    const s = store(keys());
    renameKey(s, 'p', 'age', 'ag');
    s.dispatch(graphActions.removeProperty(entities(['e']), 'age'));
    renameKey(s, 'p', 'ag', 'age');
    expect(domains(s, 'age')).toEqual(['Person or User']);
    expect(ranges(s, 'age')).toEqual(['xsd:date or xsd:integer']);
  });

  it('lets the statements follow the node that remains after a merge', () => {
    const s = store(work());
    merge(s, 'p', 'e');
    expect(current(s).rdf.domainRange[0].statements).toEqual(ofNodes(['p']));
    expect(domains(s)).toEqual(['Person or User']);
  });
});

// The diagram of the case table in LLD 5.10
const table = () => {
  const graph = work();
  graph.relationships.pop();
  graph.rdf.domainRange.pop();
  return graph;
};
const tableDomains = ['Employee', 'Person or User'];

describe('adding what the diagram already states', () => {
  it.each([
    ['all classes', ['p', 'e', 'u', 'c'], ['r0', 'r1', 'r2']],
    ['a part of the union', ['u', 'c'], ['r2']],
    ['a part with one imported class', ['p', 'c'], ['r0']],
  ])('changes nothing when %s are pasted here', (_, nodeIds, arrowIds) => {
    const s = store(table());
    const stored = current(s).rdf.domainRange;
    copyPaste(s, nodeIds, arrowIds);
    expect(current(s).nodes).toHaveLength(5 + nodeIds.length);
    expect(domains(s)).toEqual(tableDomains);
    expect(current(s).rdf.domainRange).toEqual(stored);
  });

  it('changes nothing when a part of the ranges is pasted here', () => {
    const s = store(work());
    copyPaste(s, ['p', 'a'], ['r3']);
    expect(domains(s)).toEqual(tableDomains);
    expect(ranges(s)).toEqual(['Agency', 'Company']);
  });

  it('changes nothing when a class is pasted while another one is not shown', () => {
    const s = store(work());
    predicate(s, 'r1', 'likes');
    copyPaste(s, ['p', 'c'], ['r0']);
    predicate(s, 'r1', 'worksFor');
    expect(domains(s)).toEqual(tableDomains);
    expect(ranges(s)).toEqual(['Agency', 'Company']);
  });

  it('changes nothing when the same JSON is imported again', () => {
    const s = store(table());
    const file = json(s);
    importJson(s, file);
    importJson(s, file);
    expect(domains(s)).toEqual(tableDomains);
    expect(current(s).rdf.domainRange).toEqual(table().rdf.domainRange);
  });

  it('changes nothing with one imported domain and a drawn one', () => {
    const s = store(
      diagram(
        [node('p', 'Person'), node('u', 'User'), node('c', 'Company')],
        [arrow('r0', 'p', 'worksFor', 'c'), arrow('r2', 'u', 'worksFor', 'c')],
        { domainRange: [entry('worksFor', 'domain', ofNodes(['p']))] }
      )
    );
    importJson(s, json(s));
    expect(domains(s)).toEqual(['Person or User']);
    expect(current(s).rdf.domainRange[0].statements).toEqual(ofNodes(['p']));
  });
});

// A file, or another diagram, in which `worksFor` has these domains. With
// `imported` they are separate statements, otherwise the arrows are drawn only.
const other = (names, imported = true) => {
  const ids = names.map((_, i) => 'x' + i);
  return diagram(
    [...names.map((name, i) => node(ids[i], name)), node('c', 'Company')],
    ids.map((id) => arrow('a' + id, id, 'worksFor', 'c')),
    imported
      ? {
          domainRange: [
            entry('worksFor', 'domain', ofNodes(...ids.map((id) => [id]))),
          ],
        }
      : {}
  );
};

describe('adding what is new', () => {
  it.each([
    ['Manager', ['Boss', 'Employee', 'Manager', 'Person or User']],
    ['User', ['Boss', 'Employee', 'Person or User', 'User']],
  ])('adds the statements of a file that says %s', (name, expected) => {
    const s = store(table());
    const file = JSON.stringify(other([name, 'Boss']));
    importJson(s, file);
    expect(domains(s)).toEqual(expected);
    importJson(s, file);
    expect(domains(s)).toEqual(expected);
  });

  it('keeps the drawn domain apart from those of a file that comes later', () => {
    const s = store(
      diagram(
        [node('u', 'User'), node('c', 'Company')],
        [arrow('r2', 'u', 'worksFor', 'c')]
      )
    );
    importJson(s, JSON.stringify(other(['Person', 'Employee'])));
    expect(domains(s)).toEqual(['Employee', 'Person', 'User']);
  });

  it('joins an arrow drawn after the file with the first statement', () => {
    const s = emptyStore();
    importJson(s, JSON.stringify(other(['Person', 'Employee'])));
    s.dispatch(graphActions.createNode());
    const id = current(s).nodes.at(-1).id;
    caption(s, id, 'User');
    const company = current(s).nodes.find((n) => n.caption === 'Company').id;
    draw(s, id, 'worksFor', company, 'new');
    expect(domains(s)).toEqual(tableDomains);
  });
});

describe('a single domain from arrows JSON or a paste', () => {
  it.each(['Manager', 'User'])(
    'becomes a statement of its own when %s was imported',
    (name) => {
      const s = store(table());
      const file = JSON.stringify(other([name]));
      importJson(s, file);
      const expected = ['Employee', name, 'Person or User'].sort();
      expect(domains(s)).toEqual(expected);
      // The file's nodes also give "same IRI" warnings
      expect(warnings(s)).toContain(
        `“worksFor”: the domains disagree: Person or User; Employee; ${name}. Each is exported separately, so all of them apply.`
      );
      importJson(s, file);
      expect(domains(s)).toEqual(expected);
    }
  );

  it('joins the union when it was only drawn', () => {
    const s = store(table());
    importJson(s, JSON.stringify(other(['Manager'], false)));
    expect(domains(s)).toEqual(['Employee', 'Manager or Person or User']);
  });

  it.each([
    [true, ['Employee', 'Manager', 'Person or User']],
    [false, ['Employee', 'Manager or Person or User']],
  ])(
    'is treated the same in a paste from another diagram (imported: %s)',
    (imported, expected) => {
      const source = store(other(['Manager'], imported));
      const target = store(table());
      copyPaste(source, ['x0', 'c'], ['ax0'], target);
      expect(domains(target)).toEqual(expected);
    }
  );
});

describe('pasting and importing into another diagram', () => {
  it('brings the separate statements to a diagram without the property', () => {
    const source = store(work());
    const target = emptyStore();
    copyPaste(source, ['p', 'e', 'c'], ['r0', 'r1'], target);
    expect(domains(target)).toEqual(['Employee', 'Person']);
    expect(ranges(target)).toEqual(['Company']);
  });

  it('adds them beside the arrow of a diagram with the property', () => {
    const source = store(work());
    const target = store(
      diagram(
        [node('x', 'Volunteer'), node('y', 'Club')],
        [arrow('z', 'x', 'worksFor', 'y')]
      )
    );
    copyPaste(source, ['p', 'e', 'c'], ['r0', 'r1'], target);
    expect(domains(target)).toEqual(['Employee', 'Person', 'Volunteer']);
    // The one imported range that the copy shows stays apart from the drawn Club
    expect(ranges(target)).toEqual(['Club', 'Company']);
  });

  it('keeps every stored statement of JSON imported into an empty diagram', () => {
    const s = store(work());
    const target = emptyStore();
    importJson(target, json(s));
    expect(exported(target).text).toBe(exported(s).text);
    // The nodes get the ids n0 to n4, in the order of the file
    expect(current(target).rdf.domainRange).toEqual([
      entry('worksFor', 'domain', ofNodes(['n0'], ['n1'])),
      entry('worksFor', 'range', ofNodes(['n3'], ['n4'])),
    ]);
  });

  // Two statements that are equal at the moment are still two
  it.each([
    [
      'a class has another name',
      (s) => caption(s, 'e', 'Person'),
      (s, ids) => caption(s, ids.e, 'Employee'),
    ],
    [
      'an arrow has another predicate',
      (s) => predicate(s, 'r1', 'likes'),
      (s, ids) => predicate(s, ids.r1, 'worksFor'),
    ],
  ])('also while %s', (_, change, typeBack) => {
    const graph = work();
    graph.rdf.domainRange[0] = entry(
      'worksFor',
      'domain',
      ofNodes(['p', 'e'], ['p'])
    );
    const s = store(graph);
    const full = domains(s);
    expect(full).toEqual(['Employee or Person or User', 'Person']);
    change(s);
    const file = json(s);
    const target = emptyStore();
    importJson(target, file);
    expect(exported(target).text).toBe(exported(s).text);
    // An empty diagram gives the nodes and arrows ids in the order of the file
    const idIn = (list, id) =>
      current(target)[list][current(s)[list].findIndex((x) => x.id === id)].id;
    typeBack(target, {
      e: idIn('nodes', 'e'),
      r1: idIn('relationships', 'r1'),
    });
    expect(domains(target)).toEqual(full);
    importJson(target, file);
    expect(domains(target)).toEqual(full);
  });
});
