import { vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { Parser } from 'n3';
import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { RDF } from '../model/rdf/notation';
import { planTurtleImport } from '../model/rdf/planTurtleImport';
import { canvasText } from '../model/rdf/nodeNames';
import { turtleForDiagram } from '../model/rdf/turtle';
import reducer from '../reducers';
import { getPresentGraph } from '../selectors';
import { readTurtleFor } from '../storage/readTurtle';
import { showImportDialog } from './applicationDialogs';
import { connectNodes, createNode, setRelationshipType } from './graph';
import { redo, undo } from './history';
import { setLayerShown } from './rdfLayers';
import { gettingGraphSucceeded } from './storage';
import {
  confirmTurtleImport,
  declineTurtleImport,
  fileRefusal,
  importText,
  pasteOnCanvas,
} from './turtleImport';
import { enterViewMode } from './viewMode';

// The Turtle import of the dialog and of the canvas, with the real reader,
// planner and reducers (FR-021, LLD 5.09). All names are invented.

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    measureText: (text) => ({ width: text.length * 10 }),
  });
});

const EX = 'http://example.org/';
const head = `@prefix : <${EX}> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
`;
const zoo = `${head}
:Animal a owl:Class .
:Dog a owl:Class ; rdfs:subClassOf :Animal .
:rex a :Dog ; :age 3 .
:tom a :Dog ; :knows :rex .
`;

const existing = (notation) => ({
  ...emptyGraph(notation),
  nodes: [
    {
      id: 'n0',
      position: new Point(0, 0),
      caption: 'Existing',
      labels: [],
      properties: {},
      style: {},
      ...(notation === RDF ? { layer: 'ontology' } : {}),
    },
  ],
});

const start = (graph = existing(RDF)) => {
  const store = createStore(reducer, applyMiddleware(thunk));
  store.dispatch(gettingGraphSucceeded(graph));
  return store;
};
const present = (store) => getPresentGraph(store.getState());
const dialogs = (store) => store.getState().applicationDialogs;
const result = (store) => dialogs(store).turtleImport;
const undoSteps = (store) => store.getState().graph.past.length;
const captions = (store) => present(store).nodes.map((node) => node.caption);
// What the canvas shows, which for an imported node without a label is its IRI
const texts = (store) =>
  present(store).nodes.map((node) => canvasText(node, present(store).rdf));

const inDialog = (store, text, fileName) => {
  store.dispatch(showImportDialog());
  return store.dispatch(importText(text, 100, fileName));
};
const paste = (store, text) =>
  store.dispatch(
    pasteOnCanvas({
      clipboardData: { types: ['text/plain'], getData: () => text },
    })
  );

const triples = (text) =>
  new Parser({ baseIRI: EX })
    .parse(text)
    .map((quad) =>
      [quad.subject, quad.predicate, quad.object]
        .map((term) => (term.termType === 'BlankNode' ? '_' : term.value))
        .join(' ')
    );
const missingFromExport = (store, text) => {
  const exported = turtleForDiagram(present(store), {
    ontology: true,
    assets: true,
  }).text;
  const given = new Set(triples(exported));
  return triples(text).filter((statement) => !given.has(statement));
};

const classes = (count) =>
  head +
  Array.from({ length: count }, (_, i) => `:c${i} a owl:Class .`).join('\n');
// Arrows between few individuals: each pair is one statement
const arrows = (count) => {
  const size = Math.ceil(Math.sqrt(count));
  return (
    head +
    Array.from(
      { length: count },
      (_, i) => `:a${Math.floor(i / size)} :p :a${i % size} .`
    ).join('\n')
  );
};
// Repeated statements count too (LLD 5.09, "Limits")
const many = (count) => `<${EX}a> <${EX}p> 1` + ', 1'.repeat(count - 1) + ' .';

const jsonWithOneNode = JSON.stringify({
  notation: 'RDF',
  nodes: [
    {
      id: 'n0',
      position: { x: 0, y: 0 },
      caption: 'FromJson',
      labels: [],
      properties: {},
      style: {},
      layer: 'ontology',
    },
  ],
  relationships: [],
  style: {},
});

const ways = {
  'a file': (store) => inDialog(store, zoo, 'zoo.ttl'),
  'text in the dialog': (store) => inDialog(store, zoo),
  'a paste on the canvas': (store) => paste(store, zoo),
};
const diagrams = {
  'an empty diagram': () => emptyGraph(RDF),
  'a filled diagram': () => existing(RDF),
};

describe.each(Object.entries(ways))('Turtle from %s', (way, importIt) => {
  it.each(Object.entries(diagrams))(
    'goes into %s as one undo step, with a summary and nothing missing',
    (_, graph) => {
      const store = start(graph());
      const before = present(store);
      importIt(store);

      expect(texts(store).slice(before.nodes.length).sort()).toEqual([
        'Animal',
        'Dog',
        'rex',
        'tom',
      ]);
      expect(present(store).nodes.slice(0, before.nodes.length)).toEqual(
        before.nodes
      );
      expect(result(store)).toEqual({
        summary: expect.objectContaining({
          classes: 2,
          individuals: 2,
          arrows: 4,
          hidden: 0,
          arrowLimitReached: false,
          warnings: [],
          renamedPrefixes: [],
        }),
        fromCanvas: way === 'a paste on the canvas',
      });
      expect(dialogs(store).showImportDialog).toBe(true);
      expect(missingFromExport(store, zoo)).toEqual([]);
      expect(undoSteps(store)).toBe(1);

      const after = present(store);
      importIt(store);
      expect(result(store).summary).toEqual({ nothingNew: true });
      expect(present(store)).toBe(after);
      expect(undoSteps(store)).toBe(1);

      store.dispatch(undo());
      expect(present(store)).toBe(before);
    }
  );
});

describe('what the dialog takes (LLD 5.09)', () => {
  it('reads arrows JSON and ordinary text as before', () => {
    const store = start();
    expect(inDialog(store, jsonWithOneNode)).toEqual({});
    expect(inDialog(store, 'Camp\nRidge')).toEqual({});
    expect(captions(store)).toEqual(['Existing', 'FromJson', 'Camp', 'Ridge']);
    expect(result(store)).toBeNull();
    expect(dialogs(store).showImportDialog).toBe(false);
  });

  it.each([
    ['text that starts as Turtle', `${head}\n:a :p .`, undefined, 5],
    ['a .ttl file', 'Camp\nRidge', 'camp.ttl', 1],
    ['N-Triples', `<${EX}a> <${EX}p> 1 .\n<${EX}b> <${EX}p> .`, undefined, 2],
  ])('refuses faulty %s with its line', (_, text, fileName, line) => {
    const store = start();
    const before = present(store);
    expect(inDialog(store, text, fileName)).toEqual({
      errorMessage: `Line ${line}: the text cannot be read as Turtle. Nothing was imported.`,
      refused: true,
    });
    expect(present(store)).toBe(before);
    expect(undoSteps(store)).toBe(0);
    expect(dialogs(store).showImportDialog).toBe(true);
  });

  it.each([
    ['Turtle with declarations', zoo],
    ['Turtle without them', `<a> <p> <b> .`],
  ])('refuses %s in an LPG diagram', (_, text) => {
    const store = start(existing());
    const before = present(store);
    expect(inDialog(store, text)).toEqual({
      errorMessage:
        'RDF data can only be imported into an RDF diagram. Nothing was imported. Create an RDF diagram with New, then import into it.',
      refused: true,
    });
    expect(present(store)).toBe(before);
    expect(inDialog(store, 'Camp')).toEqual({});
    expect(captions(store)).toEqual(['Existing', 'Camp']);
  });

  it('refuses more than 2 MB, also as a chosen file', () => {
    const store = start();
    const before = present(store);
    const message =
      'An RDF import can be at most 2 MB, and this is larger. Nothing was imported.';
    const large = head + '# '.repeat(1024 * 1024) + '\n:a a owl:Class .';
    expect(inDialog(store, large)).toEqual({
      errorMessage: message,
      refused: true,
    });
    expect(present(store)).toBe(before);
    const file = (name, size) => store.dispatch(fileRefusal({ name, size }));
    expect(file('a.ttl', 2 * 1024 * 1024 + 1)).toBe(message);
    expect(file('a.NT', 2 * 1024 * 1024 + 1)).toBe(message);
    expect(file('a.trig', 2 * 1024 * 1024 + 1)).toBe(message);
    expect(file('a.nq', 2 * 1024 * 1024 + 1)).toBe(message);
    expect(file('a.ttl', 2 * 1024 * 1024)).toBeNull();
    expect(file('a.json', 3 * 1024 * 1024)).toBeNull();
  });
});

describe('more than 200,000 statements (LLD 5.09, "Limits")', () => {
  const text = many(200001);
  const refusal = (verb) =>
    `An RDF import can have at most 200,000 statements, and this has more. Nothing was ${verb}.`;

  it('is refused in the dialog, and nothing changes', () => {
    const store = start();
    const before = present(store);
    expect(inDialog(store, text)).toEqual({
      errorMessage: refusal('imported'),
      refused: true,
    });
    expect(present(store)).toBe(before);
    expect(undoSteps(store)).toBe(0);
    expect(result(store)).toBeNull();
  });

  it('is refused on the canvas, and nothing changes', () => {
    const store = start();
    const before = present(store);
    paste(store, text);
    expect(dialogs(store).pasteRefusedText).toBe(refusal('pasted'));
    expect(present(store)).toBe(before);
    expect(result(store)).toBeNull();
  });

  it('is Turtle in an LPG diagram, and refused as such', () => {
    const store = start(existing());
    const before = present(store);
    expect(inDialog(store, text).errorMessage).toMatch(
      /^RDF data can only be imported into an RDF diagram\./
    );
    expect(present(store)).toBe(before);
  });
});

describe('a paste on the canvas (FR-021(i))', () => {
  it.each([
    ['plain text', 'Camp\nRidge', ['Camp', 'Ridge']],
    [
      'faulty Turtle',
      '@prefix : <x> .\n:a :p .',
      ['@prefix : <x> .', ':a :p .'],
    ],
    ['arrows JSON', jsonWithOneNode, ['FromJson']],
  ])('takes %s as before', (_, text, added) => {
    const store = start();
    paste(store, text);
    expect(captions(store)).toEqual(['Existing', ...added]);
    expect(result(store)).toBeNull();
    expect(dialogs(store).showImportDialog).toBe(false);
  });

  it('takes SVG as before, as the background picture', () => {
    const store = start();
    paste(store, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(captions(store)).toEqual(['Existing']);
    expect(present(store).style['background-image']).toMatch(
      /^data:image\/svg\+xml;base64,/
    );
    expect(result(store)).toBeNull();
  });

  it('takes Turtle in an LPG diagram as plain text, as before', () => {
    const store = start(existing());
    paste(store, ':a :p :b .');
    expect(captions(store)).toEqual(['Existing', ':a :p :b .']);
    expect(result(store)).toBeNull();
  });

  it('refuses more than 2 MB', () => {
    const store = start();
    const before = present(store);
    paste(store, head + '# '.repeat(1024 * 1024));
    expect(dialogs(store).pasteRefusedText).toBe(
      'An RDF import can be at most 2 MB, and this is larger. Nothing was pasted.'
    );
    expect(present(store)).toBe(before);
  });

  it('does nothing in view mode', () => {
    const store = start();
    store.dispatch(enterViewMode());
    const before = present(store);
    paste(store, zoo);
    expect(present(store)).toBe(before);
    expect(result(store)).toBeNull();
  });
});

describe.each([
  ['in the dialog', (store, text) => inDialog(store, text), false],
  ['on the canvas', paste, true],
])('the question before a large import %s', (_, importIt, fromCanvas) => {
  it.each([
    ['300 new nodes', classes(300), 300, 0],
    ['1,000 new arrows', arrows(1000), 32, 1000],
  ])('is not asked at %s', (_, text, nodes, newArrows) => {
    const store = start();
    importIt(store, text);
    expect(result(store).question).toBeUndefined();
    expect(present(store).nodes).toHaveLength(1 + nodes);
    expect(present(store).relationships).toHaveLength(newArrows);
  });

  it.each([
    ['301 new nodes', classes(301), 301, 0],
    ['1,001 new arrows and few nodes', arrows(1001), 32, 1001],
  ])(
    'is asked above, at %s, and nothing changes before "Import"',
    (_, text, newNodes, newArrows) => {
      const store = start();
      const before = present(store);
      importIt(store, text);
      expect(result(store)).toEqual({
        question: { newNodes, newArrows },
        fromCanvas,
      });
      expect(present(store)).toBe(before);
      expect(undoSteps(store)).toBe(0);

      // "Back", or "Cancel" on the canvas
      store.dispatch(declineTurtleImport());
      expect(result(store)).toBeNull();
      expect(dialogs(store).showImportDialog).toBe(!fromCanvas);
      store.dispatch(confirmTurtleImport());
      expect(present(store)).toBe(before);

      importIt(store, text);
      store.dispatch(confirmTurtleImport());
      expect(present(store).nodes).toHaveLength(1 + newNodes);
      expect(present(store).relationships).toHaveLength(newArrows);
      expect(result(store).summary).toBeDefined();
      expect(undoSteps(store)).toBe(1);
      store.dispatch(confirmTurtleImport());
      expect(undoSteps(store)).toBe(1);
      store.dispatch(undo());
      expect(present(store)).toBe(before);
    }
  );
});

describe('a diagram that changes while the question is open', () => {
  it('gets the import as well as the change', () => {
    const store = start();
    inDialog(store, classes(301));
    store.dispatch(createNode());
    store.dispatch(confirmTurtleImport());
    expect(present(store).nodes).toHaveLength(303);
    expect(new Set(present(store).nodes.map((node) => node.id)).size).toBe(303);
    expect(undoSteps(store)).toBe(2);
  });

  it('is never changed by the question of another diagram', () => {
    for (const importIt of [inDialog, paste]) {
      const store = start();
      importIt(store, classes(301));
      store.dispatch(gettingGraphSucceeded(existing(RDF)));
      const other = present(store);
      expect(result(store)).toBeNull();
      store.dispatch(confirmTurtleImport());
      expect(present(store)).toBe(other);
    }
  });

  it('is not changed once view mode has started', () => {
    const store = start();
    inDialog(store, classes(301));
    store.dispatch(enterViewMode());
    const before = present(store);
    store.dispatch(confirmTurtleImport());
    expect(present(store)).toBe(before);
    expect(result(store)).toBeNull();
  });

  it('never gets an import twice after another paste over the question', () => {
    const store = start();
    inDialog(store, classes(301));
    paste(store, classes(302));
    store.dispatch(confirmTurtleImport());
    store.dispatch(confirmTurtleImport());
    const names = texts(store);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeLessThanOrEqual(303);
    expect(undoSteps(store)).toBeLessThanOrEqual(1);
  });
});

describe('what the import does besides', () => {
  const domainAndRange = (domain, range, prefix) => `${head}
@prefix ex: <${prefix}> .
:p a owl:ObjectProperty ; rdfs:domain :${domain} ; rdfs:range :${range} .
:A a owl:Class . :B a owl:Class .
ex:${domain}x a owl:Class .`;

  it('draws a domain that disagrees, warns and renames a taken prefix', () => {
    const store = start(emptyGraph(RDF));
    inDialog(store, domainAndRange('A', 'B', EX + 'one/'));
    const second = domainAndRange('C', 'B', EX + 'two/');
    inDialog(store, second);
    expect(present(store).relationships.map((r) => r.type)).toEqual(['p', 'p']);
    expect(result(store).summary.warnings).toHaveLength(1);
    expect(result(store).summary.renamedPrefixes).toEqual([
      { prefix: 'ex', name: 'ex2' },
    ]);
    expect(missingFromExport(store, second)).toEqual([]);
  });

  it('keeps what it cannot draw and counts it, and exports it', () => {
    const store = start();
    const text = `${head}
:A a owl:Class ; rdfs:label "A"@en , "Ett"@sv ;
  rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ;
    owl:someValuesFrom :A ] .`;
    paste(store, text);
    expect(result(store).summary.hidden).toBeGreaterThan(0);
    expect(missingFromExport(store, text)).toEqual([]);
  });

  it('shows a hidden layer that gets nodes, and selects what it adds', () => {
    const store = start();
    store.dispatch(setLayerShown('ontology', false));
    inDialog(store, zoo);
    expect(store.getState().rdfLayers.shown.ontology).toBe(true);
    expect(store.getState().selection.entities).toHaveLength(8);
  });

  it('does not select an arrow that is added in a hidden layer', () => {
    const store = start(emptyGraph(RDF));
    inDialog(store, `${head} :A a owl:Class . :B a owl:Class .`);
    store.dispatch(setLayerShown('ontology', false));
    inDialog(store, `${head} :A rdfs:subClassOf :B .`);
    expect(present(store).relationships).toHaveLength(1);
    expect(store.getState().rdfLayers.shown.ontology).toBe(false);
    expect(store.getState().selection.entities).toEqual([]);
  });
});

// Where the new nodes go (FR-025(a), (b), (d), LLD 5.09 step 8, DES-042). No
// diagram here has more than 300 nodes.
describe('placement of the imported nodes', () => {
  const node = (id, caption, layer, x, y, style = {}) => ({
    id,
    caption,
    layer,
    position: new Point(x, y),
    labels: [],
    properties: {},
    style,
  });
  const diagramOf = (...nodes) => ({
    ...emptyGraph(RDF),
    rdf: { baseIri: EX, prefixes: [], objectProperties: [] },
    nodes,
  });

  // The positions that the grid of the plan would give, by id
  const gridFor = (graph, text) =>
    positions(planTurtleImport(graph, readTurtleFor(graph, text)).nodes);
  const positions = (nodes) =>
    Object.fromEntries(
      nodes.map(({ id, position: { x, y } }) => [id, { x, y }])
    );
  const newNodes = (graph, before) => {
    const old = new Set(before.nodes.map(({ id }) => id));
    return graph.nodes.filter(({ id }) => !old.has(id));
  };
  const span = (a, b) =>
    Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
  const radiusOf = (graph, n) => {
    const type = graph.relationships.find(
      (r) => r.fromId === n.id && r.type === 'rdf:type'
    );
    const inherited = graph.nodes.find(({ id }) => id === type?.toId)?.style;
    const of = (key) =>
      Number(n.style[key] ?? inherited?.[key] ?? graph.style[key]);
    return of('radius') + of('border-width');
  };
  const expectClear = (graph, before) =>
    newNodes(graph, before).forEach((a) =>
      graph.nodes
        .filter(({ id }) => id !== a.id)
        .forEach((b) =>
          expect(span(a, b)).toBeGreaterThanOrEqual(
            radiusOf(graph, a) + radiusOf(graph, b)
          )
        )
    );
  const expectLayout = (graph, before, grid) => {
    const added = newNodes(graph, before);
    expect(added.length).toBeGreaterThan(0);
    expect(
      added.filter(
        ({ id, position }) =>
          position.x === grid[id].x && position.y === grid[id].y
      )
    ).toEqual([]);
    expectClear(graph, before);
  };

  // "Keeper" and "rex" are individuals; "Dog" is a class with a large size, whose
  // layer is hidden
  const drawn = () =>
    diagramOf(
      node('n0', 'Keeper', 'assets', -1200, 0),
      node('n1', 'Dog', 'ontology', 1200, 0, { radius: 150 }),
      node('n2', 'rex', 'assets', -1000, 40)
    );
  const addition = `${head}
:ann :knows :Keeper . :bob :knows :Keeper . :cat :knows :Keeper .
:dan :knows :Keeper .
:rex a :Dog ; :knows :ann . :tom a :Dog ; :knows :rex .
`;

  describe.each(Object.entries(ways))('from %s', (_, importIt) => {
    const importInto = (text) =>
      importIt === ways['a paste on the canvas']
        ? (store) => paste(store, text)
        : (store) => inDialog(store, text);

    it('keeps existing nodes, covers none, comes close and is one undo step', () => {
      const store = start(drawn());
      store.dispatch(setLayerShown('ontology', false));
      const before = present(store);
      const grid = gridFor(before, addition);
      importInto(addition)(store);
      const after = present(store);

      expect(positions(after.nodes.slice(0, 3))).toEqual(
        positions(before.nodes)
      );
      expectLayout(after, before, grid);
      expect(store.getState().rdfLayers.shown.ontology).toBe(false);
      // The three that only know the keeper
      const keeper = after.nodes[0];
      newNodes(after, before)
        .filter(({ iri }) => ['bob', 'cat', 'dan'].includes(iri))
        .forEach((n) => {
          expect(span(n, keeper)).toBeLessThan(600);
          expect(span(n, keeper)).toBeLessThan(
            span({ position: grid[n.id] }, keeper)
          );
        });
      expect(undoSteps(store)).toBe(1);

      store.dispatch(undo());
      expect(present(store)).toBe(before);
      store.dispatch(redo());
      expect(positions(present(store).nodes)).toEqual(positions(after.nodes));

      const again = start(drawn());
      again.dispatch(setLayerShown('ontology', false));
      importInto(addition)(again);
      expect(positions(present(again).nodes)).toEqual(positions(after.nodes));
    });
  });

  // Distinct arrows between individuals: `count` arrows between `size` of them
  const between = (size, count) =>
    head +
    Array.from(
      { length: count },
      (_, i) =>
        `:a${i % size} :p :a${((i % size) + 1 + Math.floor(i / size)) % size} .`
    ).join('\n');

  it.each([
    ['300 new nodes and 1,000 new arrows', between(300, 1000), 300, 1000],
    ['1,000 new arrows between 32 nodes', arrows(1000), 32, 1000],
  ])(
    'uses the force layout, without a question, at %s',
    (_, text, nodes, newArrows) => {
      const store = start(emptyGraph(RDF));
      const before = present(store);
      const grid = gridFor(before, text);
      inDialog(store, text);
      expect(result(store).question).toBeUndefined();
      const after = present(store);
      expect(after.nodes).toHaveLength(nodes);
      expect(after.relationships).toHaveLength(newArrows);
      expectLayout(after, before, grid);
    },
    60000
  );

  it('uses the grid, after the question, at 1,001 new arrows between 32 nodes', () => {
    const store = start(emptyGraph(RDF));
    const grid = gridFor(present(store), arrows(1001));
    inDialog(store, arrows(1001));
    expect(result(store).question).toEqual({ newNodes: 32, newArrows: 1001 });
    store.dispatch(confirmTurtleImport());
    expect(positions(present(store).nodes)).toEqual(grid);
  });

  it('uses the force layout when the plan made after a change is below the limit', () => {
    const store = start(
      diagramOf(
        node('n0', 'a0', 'assets', -300, 0),
        node('n1', 'a1', 'assets', 300, 0)
      )
    );
    inDialog(store, arrows(1001));
    expect(result(store).question).toEqual({ newNodes: 30, newArrows: 1001 });
    // The user draws one of the arrows of the file
    store.dispatch(connectNodes(['n0'], ['n1']));
    store.dispatch(
      setRelationshipType(
        {
          entities: present(store).relationships.map(({ id }) => ({
            entityType: 'relationship',
            id,
          })),
        },
        'p'
      )
    );
    const before = present(store);
    const grid = gridFor(before, arrows(1001));
    store.dispatch(confirmTurtleImport());
    const after = present(store);
    expect(after.relationships).toHaveLength(1001);
    expect(positions(after.nodes.slice(0, 2))).toEqual(positions(before.nodes));
    expectLayout(after, before, grid);
  });
});

// TriG and N-Quads (FR-021(j), LLD 5.09). Each pair has the same statements in
// the same order; TriG and N-Quads say one of them in two graphs.
describe('TriG and N-Quads', () => {
  const prefix = `@prefix : <${EX}> .\n`;
  const turtle = `${prefix}
:s1 :about :acme ; :name _:n .
:acme a :Entity .
_:n :fullName "Acme Holdings" .
`;
  const trig = `${prefix}
:s1 { :s1 :about :acme ; :name _:n . }
:s2 { :acme a :Entity . }
:s3 { :acme a :Entity . }
_:n :fullName "Acme Holdings" .
`;
  const type = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>';
  const rows = [
    [`<${EX}s1> <${EX}about> <${EX}acme>`, `<${EX}s1>`],
    [`<${EX}s1> <${EX}name> _:n`, `<${EX}s1>`],
    [`<${EX}acme> ${type} <${EX}Entity>`, `<${EX}s2>`],
    [`<${EX}acme> ${type} <${EX}Entity>`, `<${EX}s3>`],
    [`_:n <${EX}fullName> "Acme Holdings"`, ''],
  ];
  const nQuads = rows.map(([spo, g]) => `${spo} ${g} .`).join('\n');
  const nTriples = [...new Set(rows.map(([spo]) => `${spo} .`))].join('\n');

  const diagramFrom = (importIt) => {
    const store = start(emptyGraph(RDF));
    importIt(store);
    return present(store);
  };

  describe.each([
    ['TriG', trig, turtle, 'owners.trig'],
    ['N-Quads', nQuads, nTriples, 'owners.nq'],
  ])('%s', (_, text, same, fileName) => {
    it.each([
      ['a file', (store) => inDialog(store, text, fileName)],
      ['text in the dialog', (store) => inDialog(store, text)],
      ['a paste on the canvas', (store) => paste(store, text)],
    ])('from %s gives the diagram of the same statements', (_, importIt) => {
      const store = start(emptyGraph(RDF));
      const before = present(store);
      importIt(store);
      expect(present(store).nodes.length).toBeGreaterThan(0);
      expect(present(store)).toEqual(
        diagramFrom((other) => inDialog(other, same))
      );
      expect(missingFromExport(store, same)).toEqual([]);
      expect(undoSteps(store)).toBe(1);
      importIt(store);
      expect(result(store).summary).toEqual({ nothingNew: true });
      expect(undoSteps(store)).toBe(1);
      store.dispatch(undo());
      expect(present(store)).toBe(before);
    });
  });

  const faulty = `${prefix}\n:g {\n  :a :p . }`;

  it.each([
    ['faulty TriG, pasted', faulty, undefined, 'TriG', 4],
    ['faulty TriG, as a file', faulty, 'a.trig', 'TriG', 4],
    ['faulty N-Quads, as a file', `<${EX}a> <${EX}p> .`, 'a.nq', 'N-Quads', 1],
    [
      'a stray fourth term',
      `${prefix}:a :p 1 .\n:a :p "x" :b .`,
      undefined,
      'Turtle',
      3,
    ],
    ['a .ttl file with a graph', trig, 'a.ttl', 'Turtle', 3],
  ])('refuses %s, and nothing changes', (_, text, fileName, format, line) => {
    const store = start();
    const before = present(store);
    expect(inDialog(store, text, fileName)).toEqual({
      errorMessage: `Line ${line}: the text cannot be read as ${format}. Nothing was imported.`,
      refused: true,
    });
    expect(present(store)).toBe(before);
    expect(undoSteps(store)).toBe(0);
  });

  it('takes faulty TriG on the canvas as plain text', () => {
    const store = start();
    paste(store, faulty);
    expect(captions(store)).toContain('  :a :p . }');
    expect(result(store)).toBeNull();
  });

  it.each([
    ['TriG', trig],
    ['N-Quads', nQuads],
  ])('refuses %s in an LPG diagram', (_, text) => {
    const store = start(existing());
    const before = present(store);
    expect(inDialog(store, text).errorMessage).toMatch(
      /^RDF data can only be imported into an RDF diagram\./
    );
    expect(present(store)).toBe(before);
  });

  it('takes tab-separated text as cells, not as RDF', () => {
    const cells = 'Camp\tRidge\nLake\tPeak';
    const store = start();
    expect(inDialog(store, cells)).toEqual({});
    expect(captions(store)).toEqual([
      'Existing',
      'Camp',
      'Ridge',
      'Lake',
      'Peak',
    ]);
    expect(result(store)).toBeNull();
    const other = start();
    paste(other, cells);
    expect(captions(other)).toEqual(captions(store));
    expect(result(other)).toBeNull();
  });

  it('gets a large .trig file as well as a change made while the question is open', () => {
    const store = start();
    const large =
      prefix +
      '@prefix owl: <http://www.w3.org/2002/07/owl#> .\n' +
      Array.from(
        { length: 301 },
        (_, i) => `:g${i} { :c${i} a owl:Class . }`
      ).join('\n');
    inDialog(store, large, 'large.trig');
    expect(result(store).question).toEqual({ newNodes: 301, newArrows: 0 });
    store.dispatch(createNode());
    store.dispatch(confirmTurtleImport());
    expect(present(store).nodes).toHaveLength(303);
    expect(result(store).summary).toBeDefined();
    expect(undoSteps(store)).toBe(2);
  });
});
