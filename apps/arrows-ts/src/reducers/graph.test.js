import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import {
  addSuperclass,
  addTypes,
  connectNodes,
  createNode,
  createNodesAndRelationships,
  deleteSelection,
  duplicateSelection,
  mergeNodes,
  mergeOnPropertyValues,
  moveNodes,
  removeProperty,
  removeTypes,
  renameProperty,
  reverseRelationships,
  setArrowsProperty,
  setBaseIri,
  setGraphStyles,
  setNodeCaption,
  setObjectProperty,
  setPrefix,
  setProperty,
  setRelationshipType,
} from '../actions/graph';
import { redo, undo } from '../actions/history';
import { setActiveLayer, setLayerShown } from '../actions/rdfLayers';
import { toggleSelection } from '../actions/selection';
import {
  gettingGraphSucceeded,
  newLocalStorageDiagram,
} from '../actions/storage';
import { tryImport } from '../actions/import';
import { importText } from '../actions/turtleImport';
import { panBy } from '../actions/zoom';
import {
  enterViewMode,
  keepLayout,
  viewNodeDragged,
} from '../actions/viewMode';
import { emptyGraph } from '../model/Graph';
import { Guides } from '../model/guides/guides';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import { getGraph } from '../selectors';
import { constructGraphFromFile } from '../storage/constructGraphFromFile';
import reducer from './index';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});
// Measuring needs a real canvas context
vi.mock('../graphics/utils/geometryUtils', async (importOriginal) => ({
  ...(await importOriginal()),
  calculateBoundingBox: () => ({ left: 0, right: 100, top: 0, bottom: 100 }),
}));

const node = (id, layer) => ({
  id,
  caption: id,
  position: new Point(0, 0),
  labels: [],
  properties: { size: 'big' },
  style: { radius: 50 },
  ...(layer && { layer }),
});
const arrow = (id, fromId, toId, type) => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
  style: {},
});
// Two classes and two individuals; n2 is of type n0
const rdfGraph = {
  ...emptyGraph('RDF'),
  nodes: [
    node('n0', 'ontology'),
    node('n1', 'ontology'),
    node('n2', 'assets'),
    node('n3', 'assets'),
  ],
  relationships: [arrow('n0', 'n2', 'n0', 'rdf:type')],
};
const lpgGraph = {
  nodes: [node('n0'), node('n1')],
  relationships: [arrow('n0', 'n0', 'n1', 'KNOWS')],
  style: emptyGraph().style,
};

let store;
const open = (storedGraph) => {
  store = createStore(reducer, applyMiddleware(thunkMiddleware));
  store.dispatch(gettingGraphSucceeded(storedGraph));
};
const present = () => store.getState().graph.present;
const steps = () => store.getState().graph.past.length;
const nodes = (...ids) => ids.map((id) => ({ entityType: 'node', id }));
const arrows = (...ids) =>
  ids.map((id) => ({ entityType: 'relationship', id }));
const select = (entities) =>
  store.dispatch(toggleSelection(entities, 'replace'));
const ends = () =>
  present().relationships.map((r) => [r.fromId, r.toId, r.type]);

describe('an RDF diagram', () => {
  beforeEach(() => open(rdfGraph));
  afterEach(() => {
    expect(present().notation).toEqual('RDF');
    expect(present().rdf).toBeDefined();
    present().nodes.forEach(({ layer }) =>
      expect(['ontology', 'assets']).toContain(layer)
    );
  });

  it('creates nodes in the active layer', () => {
    store.dispatch(createNode());
    store.dispatch(setActiveLayer('assets'));
    store.dispatch(createNodesAndRelationships(['n1'], new Vector(100, 0)));
    expect(
      present()
        .nodes.slice(4)
        .map(({ layer }) => layer)
    ).toEqual(['ontology', 'assets']);
    expect(ends()[1]).toEqual(['n5', 'n1', 'rdf:type']);
    store.dispatch(undo());
    store.dispatch(undo());
    expect(present()).toBe(rdfGraph);
    store.dispatch(redo());
  });

  it('makes a type from either end, once', () => {
    store.dispatch(connectNodes(['n1', 'n0'], ['n2', 'n2']));
    expect(ends()).toEqual([
      ['n2', 'n0', 'rdf:type'],
      ['n2', 'n1', 'rdf:type'],
    ]);
    store.dispatch(connectNodes(['n2'], ['n1']));
    expect(steps()).toEqual(1);
  });

  it('adds and removes a type without changing the selection', () => {
    select(nodes('n3'));
    store.dispatch(addTypes(['n3'], ['n0']));
    expect(ends()[1]).toEqual(['n3', 'n0', 'rdf:type']);
    store.dispatch(removeTypes({ [present().relationships[1].id]: true }));
    expect(ends()).toEqual([['n2', 'n0', 'rdf:type']]);
    expect(store.getState().selection.entities).toEqual(nodes('n3'));
  });

  it('draws the arrow of a superclass and nothing else (FR-034(d))', () => {
    select(nodes('n0'));
    store.dispatch(addSuperclass('n0', 'n1'));
    expect(ends()[1]).toEqual(['n0', 'n1', 'rdfs:subClassOf']);
    expect(steps()).toEqual(1);
    expect(store.getState().selection.entities).toEqual(nodes('n0'));
    expect(store.getState().quickPick).toBeNull();
  });

  it('loses no comment or link when nodes are duplicated and merged (FR-034(c))', () => {
    const withNotes = (id, properties) => ({
      ...node(id, 'ontology'),
      properties,
    });
    open({
      ...rdfGraph,
      nodes: [
        withNotes('n0', { 'rdfs:comment': 'One', 'rdfs:seeAlso': 'a', k: '' }),
        withNotes('n1', {
          'rdfs:comment': 'Two',
          'rdfs:comment ': 'One',
          'rdfs:seeAlso': 'b',
          k: 'xsd:date',
        }),
      ],
      relationships: [],
    });
    select(nodes('n1'));
    store.dispatch(duplicateSelection());
    expect(present().nodes[2].properties).toEqual(
      present().nodes[1].properties
    );
    store.dispatch(mergeNodes({ entities: nodes('n0', 'n1') }));
    expect(present().nodes[0].properties).toEqual({
      'rdfs:comment': 'One',
      'rdfs:comment ': 'Two',
      'rdfs:seeAlso': 'a',
      'rdfs:seeAlso ': 'b',
      k: 'xsd:date',
    });
  });

  it('keeps range and "subproperty of" of a datatype property through a merge, and adds one superclass arrow (FR-035, FR-034(d))', () => {
    const withProperties = (id, properties) => ({
      ...node(id, 'ontology'),
      properties,
    });
    const settings = [{ name: 'born', subPropertyOf: 'started' }];
    open({
      ...rdfGraph,
      rdf: { ...rdfGraph.rdf, objectProperties: settings },
      nodes: [
        withProperties('n0', {}),
        withProperties('n1', { born: 'xsd:date' }),
        node('n2', 'ontology'),
      ],
      relationships: [],
    });
    store.dispatch(mergeNodes({ entities: nodes('n0', 'n1') }));
    expect(present().nodes[0].properties).toEqual({ born: 'xsd:date' });
    expect(present().rdf.objectProperties).toEqual(settings);

    store.dispatch(addSuperclass('n0', 'n2'));
    expect(present().nodes).toHaveLength(2);
    expect(ends()).toEqual([['n0', 'n2', 'rdfs:subClassOf']]);
  });

  it('keeps types that are not shown when an individual is duplicated', () => {
    // An earlier copy of the class does not take over the type
    select(nodes('n1', 'n0'));
    store.dispatch(duplicateSelection());
    store.dispatch(setLayerShown('ontology', false));
    select(nodes('n2'));
    store.dispatch(duplicateSelection());
    const copy = present().nodes[present().nodes.length - 1];
    expect(copy.layer).toEqual('assets');
    expect(ends()).toContainEqual([copy.id, 'n0', 'rdf:type']);
    expect(store.getState().selection.entities).toEqual(nodes(copy.id));
  });

  it('keeps the IRI, the label and the language when a node is duplicated or merged', () => {
    const names = { caption: 'Hound', iri: 'Dog', language: 'en' };
    open({
      ...rdfGraph,
      nodes: [{ ...node('n0', 'ontology'), ...names }, node('n1', 'ontology')],
      relationships: [],
    });
    select(nodes('n0'));
    store.dispatch(duplicateSelection());
    expect(present().nodes).toHaveLength(3);
    expect(present().nodes[2]).toMatchObject(names);
    store.dispatch(mergeNodes({ entities: nodes('n0', 'n1') }));
    expect(present().nodes[0]).toMatchObject(names);
  });

  it('adds nothing when a type arrow is duplicated', () => {
    select(arrows('n0'));
    store.dispatch(duplicateSelection());
    expect(steps()).toEqual(0);
  });

  it('merges nodes only within a layer, without a double type', () => {
    store.dispatch(mergeNodes({ entities: nodes('n0', 'n2') }));
    expect(steps()).toEqual(0);

    store.dispatch(connectNodes(['n3'], ['n0']));
    store.dispatch(
      mergeOnPropertyValues({ entities: nodes('n0', 'n1', 'n2', 'n3') }, 'size')
    );
    expect(present().nodes.map(({ id }) => id)).toEqual(['n0', 'n2']);
    expect(ends()).toEqual([['n2', 'n0', 'rdf:type']]);
  });

  it('deletes a node with its arrows', () => {
    select(nodes('n0'));
    store.dispatch(deleteSelection());
    expect(present().nodes).toHaveLength(3);
    expect(present().relationships).toEqual([]);
  });

  it('imports nodes and prefixes in one undo step', () => {
    const rdf = {
      ...rdfGraph.rdf,
      prefixes: [{ prefix: 'ex', namespace: 'http://ex.org/' }],
    };
    store.dispatch({
      category: 'GRAPH',
      type: 'IMPORT_NODES_AND_RELATIONSHIPS',
      nodes: [node('n4', 'assets')],
      relationships: [],
      rdf,
    });
    expect(present().rdf).toBe(rdf);
    expect(steps()).toEqual(1);
    store.dispatch(undo());
    expect(present()).toBe(rdfGraph);
  });

  it('sets the base IRI, a prefix and the settings of a property', () => {
    store.dispatch(setBaseIri('http://b.org/'));
    store.dispatch(setPrefix(null, 'ex', 'http://ex.org/'));
    store.dispatch(setPrefix('ex', 'e', 'http://b.org/'));
    store.dispatch(setObjectProperty('eats', { functional: true }));
    store.dispatch(setObjectProperty('e:eats', { symmetric: true }));
    expect(present().rdf).toEqual({
      baseIri: 'http://b.org/',
      prefixes: [{ prefix: 'e', namespace: 'http://b.org/' }],
      objectProperties: [{ name: 'e:eats', symmetric: true }],
      followsClassStyle: true,
      nodeLabels: true,
    });
    store.dispatch(setObjectProperty('eats', { functional: false }));
    expect(present().rdf.objectProperties).toEqual([]);
    expect(steps()).toEqual(6);
  });

  it('does not turn an arrow when its predicate is set', () => {
    store.dispatch(connectNodes(['n0'], ['n1']));
    const selection = store.getState().selection;
    store.dispatch(setRelationshipType(selection, 'rdfs:subClassOf'));
    expect(ends()[1]).toEqual(['n0', 'n1', 'rdfs:subClassOf']);
    expect(steps()).toEqual(2);
  });

  it('changes only the node when a node and an arrow get a property', () => {
    const both = { entities: [...nodes('n2'), ...arrows('n0')] };
    const arrowBefore = present().relationships[0];
    const check = (properties) => {
      expect(present().nodes[2].properties).toEqual(properties);
      expect(present().relationships[0]).toBe(arrowBefore);
    };
    store.dispatch(setProperty(both, 'age', '7'));
    check({ size: 'big', age: '7' });
    store.dispatch(renameProperty(both, 'age', 'years'));
    check({ size: 'big', years: '7' });
    store.dispatch(removeProperty(both, 'years'));
    check({ size: 'big' });
  });

  it('keeps the further labels in a copy and a merge (FR-033(j))', () => {
    const labelled = (id, language, properties) => ({
      ...node(id, 'ontology'),
      language,
      properties,
    });
    open({
      ...rdfGraph,
      nodes: [
        labelled('n0', 'en', { 'rdfs:label': '"Hund"@sv' }),
        labelled('n1', 'de', {
          'rdfs:label': 'Chien',
          'rdfs:label ': '"Hund"@sv',
        }),
      ],
      relationships: [],
    });
    select(nodes('n0'));
    store.dispatch(duplicateSelection());
    expect(present().nodes[2]).toMatchObject({
      caption: 'n0',
      language: 'en',
      properties: { 'rdfs:label': '"Hund"@sv' },
    });
    store.dispatch(undo());

    store.dispatch(mergeNodes({ entities: nodes('n0', 'n1') }));
    expect(present().nodes).toHaveLength(1);
    // The first label of the node that goes away is not kept
    expect(present().nodes[0]).toMatchObject({ caption: 'n0', language: 'en' });
    expect(present().nodes[0].properties).toEqual({
      'rdfs:label': '"Hund"@sv',
      'rdfs:label ': 'Chien',
    });
  });

  it('makes no undo step when nothing changes', () => {
    store.dispatch(connectNodes(['n0'], ['n1']));
    const aClassArrow = { entities: arrows('n1') };
    store.dispatch(setRelationshipType(aClassArrow, 'eats'));
    store.dispatch(setObjectProperty('eats', { functional: true }));
    const before = present();

    store.dispatch(setRelationshipType(aClassArrow, 'eats'));
    store.dispatch(setRelationshipType({ entities: arrows('n0') }, 'eats'));
    store.dispatch(reverseRelationships({ entities: arrows('n0') }));
    store.dispatch(
      setObjectProperty('eats', { functional: true, inverseOf: '' })
    );
    expect(present()).toBe(before);
    expect(steps()).toEqual(3);

    store.dispatch(reverseRelationships({ entities: arrows('n0', 'n1') }));
    expect(ends()).toEqual([
      ['n2', 'n0', 'rdf:type'],
      ['n1', 'n0', 'eats'],
    ]);
  });
});

describe('an LPG diagram', () => {
  beforeEach(() => open(lpgGraph));

  it('gets no new fields', () => {
    store.dispatch(createNode());
    store.dispatch(connectNodes(['n0'], ['n1']));
    store.dispatch(mergeNodes({ entities: nodes('n0', 'n1') }));
    expect(Object.keys(present()).sort()).toEqual([
      'nodes',
      'relationships',
      'style',
    ]);
    present().nodes.forEach((n) => expect(n).not.toHaveProperty('layer'));
    expect(ends()).toEqual([
      ['n0', 'n0', 'KNOWS'],
      ['n0', 'n0', ''],
    ]);
  });

  it('undoes a style change of a node and of an arrow', () => {
    store.dispatch(setArrowsProperty({ entities: nodes('n0') }, 'radius', 90));
    store.dispatch(
      setArrowsProperty({ entities: arrows('n0') }, 'arrow-width', 9)
    );
    expect(present().nodes[0].style.radius).toEqual(90);
    expect(present().relationships[0].style['arrow-width']).toEqual(9);
    store.dispatch(undo());
    expect(present().relationships[0].style).toEqual({});
    store.dispatch(undo());
    expect(present().nodes[0].style.radius).toEqual(50);
  });

  it('keeps the layout of view mode as its own undo step', () => {
    const move = (x) =>
      moveNodes(
        null,
        null,
        [{ nodeId: 'n0', position: new Point(x, 0) }],
        new Guides()
      );
    store.dispatch(move(10));
    const drawn = present();

    store.dispatch(enterViewMode());
    store.dispatch(viewNodeDragged('n0', new Point(70, 7), null));
    expect(getGraph(store.getState()).nodes[0].position).toEqual(
      new Point(70, 7)
    );
    expect(present()).toBe(drawn);
    store.dispatch(keepLayout());
    expect(store.getState().viewMode.active).toBe(false);
    store.dispatch(move(20));
    expect(steps()).toEqual(3);
    store.dispatch(undo());
    expect(present().nodes[0].position).toEqual(new Point(70, 7));
    store.dispatch(undo());
    expect(present()).toBe(drawn);
  });

  it('makes no undo step when the layout does not differ', () => {
    store.dispatch(enterViewMode());
    store.dispatch(viewNodeDragged('n0', new Point(0, 0), null));
    store.dispatch(keepLayout());
    expect(steps()).toEqual(0);
  });

  it('undoes only what was done in view mode', () => {
    store.dispatch(setNodeCaption({ entities: nodes('n0') }, 'A'));
    store.dispatch(enterViewMode());
    store.dispatch(undo());
    expect(present().nodes[0].caption).toEqual('A');
    store.dispatch(setNodeCaption({ entities: nodes('n0') }, 'B'));
    store.dispatch(undo());
    expect(present().nodes[0].caption).toEqual('A');
  });
});

describe('a new diagram (FR-037)', () => {
  const create = (notation) => {
    store = createStore(reducer, applyMiddleware(thunkMiddleware));
    store.dispatch(newLocalStorageDiagram(notation));
  };
  const file = {
    ...emptyGraph('RDF'),
    nodes: [{ ...node('a', 'ontology'), position: { x: 0, y: 0 } }],
  };
  file.rdf.baseIri = 'http://zoo.org/';
  const turtle = `@prefix : <http://zoo.org/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
:a a owl:Class .`;

  it('has one selected individual in RDF, which undo does not take away', () => {
    create('RDF');
    const { nodes: before } = present();
    expect(before).toMatchObject([
      { layer: 'assets', caption: '', properties: {}, style: {} },
    ]);
    expect(store.getState().selection.entities).toEqual(nodes(before[0].id));
    expect(store.getState().rdfLayers).toEqual({
      shown: { ontology: true, assets: true },
      active: 'assets',
    });
    store.dispatch(undo());
    expect(present().nodes).toBe(before);
  });

  it('is as before in LPG', () => {
    create('LPG');
    expect(present()).toEqual(emptyGraph());
    expect(store.getState().selection.entities).toEqual([]);
    expect(store.getState().rdfLayers.active).toEqual('ontology');
  });

  it.each([
    ['Turtle', () => importText(turtle, 100)],
    ['arrows JSON', () => tryImport(JSON.stringify(file), 100)],
  ])('has its individual replaced by an import of %s', (_, importFile) => {
    create('RDF');
    const before = present();
    // A pan of what counts as nothing does not place the view (FR-031(a))
    store.dispatch(panBy(new Vector(10, 10)));
    expect(store.getState().viewPlacement.byUser).toBe(false);
    expect(store.dispatch(importFile())).toEqual({});
    expect(present().nodes).toHaveLength(1);
    expect(present().nodes[0].layer).toEqual('ontology');
    expect(present().rdf.baseIri).toEqual('http://zoo.org/');
    expect(steps()).toEqual(1);
    store.dispatch(undo());
    expect(present()).toBe(before);

    // Once it has something of its own, it stays, with its base IRI
    store.dispatch(setArrowsProperty({ entities: nodes('n0') }, 'radius', 60));
    const [own] = present().nodes;
    store.dispatch(importFile());
    expect(present().nodes[0]).toEqual(own);
    expect(present().nodes).toHaveLength(2);
    expect(present().rdf.baseIri).toEqual('http://example.org/');
  });

  it('keeps several labels in an import of arrows JSON, also a paste (FR-033(j))', () => {
    create('RDF');
    const names = {
      caption: 'Dog',
      language: 'en',
      iri: 'Hound',
      properties: { 'rdfs:label': '"Hund"@sv', 'rdfs:label ': '"Chien"@fr' },
    };
    const text = JSON.stringify({
      ...file,
      nodes: [{ ...file.nodes[0], ...names }],
    });
    store.dispatch(tryImport(text, 100));
    expect(present().nodes).toMatchObject([names]);
  });

  it('keeps an individual that has been written on at an import (FR-037(e))', () => {
    create('RDF');
    store.dispatch(setNodeCaption({ entities: nodes('n0') }, 'Rex'));
    const [written] = present().nodes;
    store.dispatch(importText(turtle, 100));
    expect(present().nodes).toHaveLength(2);
    expect(present().nodes[0]).toEqual(written);
    expect(present().rdf.baseIri).toEqual('http://example.org/');
  });

  it('gives an older RDF diagram without nodes none when it is opened (FR-037(d))', () => {
    const older = emptyGraph('RDF');
    delete older.rdf.nodeLabels;
    open(constructGraphFromFile(older).graph);
    expect(present().nodes).toEqual([]);
    expect(store.getState().selection.entities).toEqual([]);
  });
});

describe('the table theme (FR-043, LLD 5.15)', () => {
  it('sets rdf.classTables, another theme removes it, and undo brings it back', () => {
    open(rdfGraph);
    store.dispatch(setGraphStyles({ radius: 80 }, true));
    const tables = present();
    expect(tables.rdf.classTables).toBe(true);
    expect(tables.style.radius).toEqual(80);
    expect(tables.nodes).toBe(rdfGraph.nodes);
    expect(tables.relationships).toBe(rdfGraph.relationships);
    expect(steps()).toEqual(1);

    store.dispatch(setGraphStyles({ radius: 50 }, false));
    expect(present().rdf).not.toHaveProperty('classTables');
    expect(present().nodes).toBe(rdfGraph.nodes);
    expect(present().relationships).toBe(rdfGraph.relationships);
    store.dispatch(undo());
    expect(present()).toBe(tables);
    store.dispatch(undo());
    expect(present()).toBe(rdfGraph);
  });

  it('gives an LPG diagram no rdf', () => {
    open(lpgGraph);
    store.dispatch(setGraphStyles({ radius: 80 }, true));
    expect(present().style.radius).toEqual(80);
    expect(present()).not.toHaveProperty('rdf');
  });
});
