import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import {
  connectNodes,
  createNodesAndRelationships,
  deleteSelection,
  setRelationshipType,
} from '../actions/graph';
import { redo, undo } from '../actions/history';
import { chooseInQuickPick, closeQuickPick } from '../actions/quickPick';
import { setActiveLayer, setLayerShown } from '../actions/rdfLayers';
import {
  activateEditingOf,
  toggleSelection,
  tryActivateEditing,
} from '../actions/selection';
import { gettingGraphSucceeded } from '../actions/storage';
import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import reducer from './index';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const node = (id, layer) => ({
  id,
  caption: id,
  position: new Point(0, 0),
  labels: [],
  properties: {},
  style: {},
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
  relationships: [
    arrow('n0', 'n2', 'n0', 'rdf:type'),
    arrow('n1', 'n0', 'n1', ''),
  ],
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
const quickPick = () => store.getState().quickPick;
const steps = () => store.getState().graph.past.length;
const ends = (id) => {
  const { fromId, toId, type } = store
    .getState()
    .graph.present.relationships.find((r) => r.id === id);
  return [fromId, toId, type];
};
const relationship = (id) => ({ entityType: 'relationship', id });
const dragOut = (...sourceNodeIds) =>
  store.dispatch(
    createNodesAndRelationships(sourceNodeIds, new Vector(100, 0))
  );

describe('after a gesture in an RDF diagram', () => {
  beforeEach(() => open(rdfGraph));

  it('keeps the arrow from the old class to the new one for rdfs:subClassOf, in one step', () => {
    dragOut('n0');
    expect(quickPick()).toEqual({ relationshipIds: ['n2'], newClass: true });
    expect(store.getState().selection.entities).toEqual([relationship('n2')]);
    expect(ends('n2')).toEqual(['n0', 'n4', '']);

    store.dispatch(chooseInQuickPick('rdfs:subClassOf'));
    expect(quickPick()).toBeNull();
    expect(ends('n2')).toEqual(['n0', 'n4', 'rdfs:subClassOf']);
    expect(steps()).toEqual(2);
    store.dispatch(undo());
    expect(ends('n2')).toEqual(['n0', 'n4', '']);
  });

  it('keeps the direction for another choice, and on cancel', () => {
    dragOut('n0');
    store.dispatch(chooseInQuickPick('eats'));
    expect(ends('n2')).toEqual(['n0', 'n4', 'eats']);

    dragOut('n0');
    store.dispatch(closeQuickPick());
    expect(quickPick()).toBeNull();
    expect(ends('n3')).toEqual(['n0', 'n5', '']);
    expect(steps()).toEqual(3);
  });

  it('does not open for a type', () => {
    dragOut('n2');
    expect(ends('n2')).toEqual(['n2', 'n4', 'rdf:type']);
    store.dispatch(setActiveLayer('assets'));
    dragOut('n1');
    expect(ends('n3')).toEqual(['n5', 'n1', 'rdf:type']);
    store.dispatch(connectNodes(['n0'], ['n3']));
    store.dispatch(connectNodes(['n0'], ['n2']));
    expect(quickPick()).toBeNull();
    expect(steps()).toEqual(3);
  });

  it('keeps the drawn direction between existing nodes', () => {
    store.dispatch(connectNodes(['n0'], ['n1']));
    expect(quickPick()).toEqual({ relationshipIds: ['n2'], newClass: false });
    store.dispatch(chooseInQuickPick('rdfs:subClassOf'));
    expect(ends('n2')).toEqual(['n0', 'n1', 'rdfs:subClassOf']);

    store.dispatch(setActiveLayer('assets'));
    dragOut('n2');
    expect(quickPick()).toEqual({ relationshipIds: ['n3'], newClass: false });
  });

  it('gives several arrows one choice, but only those of one kind', () => {
    dragOut('n0', 'n1', 'n2');
    expect(quickPick().relationshipIds).toEqual(['n2', 'n3']);
    store.dispatch(chooseInQuickPick('rdfs:subClassOf'));
    expect(ends('n2')).toEqual(['n0', 'n4', 'rdfs:subClassOf']);
    expect(ends('n3')).toEqual(['n1', 'n5', 'rdfs:subClassOf']);
    expect(steps()).toEqual(2);

    store.dispatch(connectNodes(['n2', 'n0'], ['n3', 'n1']));
    expect(quickPick().relationshipIds).toEqual(['n5']);
    // The arrow of the dragged node is a type
    store.dispatch(connectNodes(['n1', 'n2'], ['n3', 'n3']));
    expect(quickPick().relationshipIds).toEqual(['n8']);
  });

  it('stays as it is when an arrow is edited while it is open', () => {
    dragOut('n0', 'n1');
    const before = quickPick();
    store.dispatch(tryActivateEditing());
    store.dispatch(activateEditingOf(relationship('n1')));
    expect(quickPick()).toBe(before);
    expect(store.getState().selection.entities).toHaveLength(2);

    // Nodes are edited all the same
    store.dispatch(activateEditingOf({ entityType: 'node', id: 'n0' }));
    expect(store.getState().selection.editing).toMatchObject({ id: 'n0' });
  });

  it('closes on undo, redo and a layer change', () => {
    dragOut('n0');
    store.dispatch(undo());
    expect(quickPick()).toBeNull();
    store.dispatch(redo());
    dragOut('n0');
    store.dispatch(setLayerShown('assets', false));
    expect(quickPick()).toBeNull();
  });

  it('closes on delete, view mode and another diagram', () => {
    const closing = [
      () => store.dispatch(deleteSelection()),
      () => store.dispatch({ type: 'ENTER_VIEW_MODE' }),
      () => store.dispatch(gettingGraphSucceeded(rdfGraph)),
    ];
    closing.forEach((close) => {
      open(rdfGraph);
      dragOut('n0');
      close();
      expect(quickPick()).toBeNull();
    });
  });

  it('keeps the predicate an arrow had when it is cancelled', () => {
    store.dispatch(connectNodes(['n0'], ['n1']));
    store.dispatch(chooseInQuickPick('eats'));
    const before = store.getState().graph;
    store.dispatch(toggleSelection([relationship('n2')], 'replace'));
    store.dispatch(tryActivateEditing());
    expect(quickPick()).not.toBeNull();
    store.dispatch(closeQuickPick());
    expect(store.getState().graph).toBe(before);
  });
});

describe('editing an arrow on the canvas', () => {
  const ways = {
    'Enter or typing': (id) => {
      store.dispatch(toggleSelection([relationship(id)], 'replace'));
      store.dispatch(tryActivateEditing());
    },
    activateEditingOf: (id) =>
      store.dispatch(activateEditingOf(relationship(id))),
  };

  it.each(Object.entries(ways))('%s', (_, edit) => {
    open(rdfGraph);
    edit('n0');
    expect(quickPick()).toBeNull();
    expect(store.getState().selection.editing).toBeUndefined();
    edit('n1');
    expect(quickPick()).toEqual({ relationshipIds: ['n1'], newClass: false });
    expect(store.getState().selection.editing).toBeUndefined();

    open(lpgGraph);
    edit('n0');
    expect(quickPick()).toBeNull();
    expect(store.getState().selection.editing).toMatchObject(
      relationship('n0')
    );
  });

  it('never opens the quick-pick in LPG', () => {
    open(lpgGraph);
    dragOut('n0');
    store.dispatch(connectNodes(['n0'], ['n1']));
    store.dispatch(setRelationshipType(store.getState().selection, 'KNOWS'));
    expect(quickPick()).toBeNull();
    expect(steps()).toEqual(3);
  });
});
