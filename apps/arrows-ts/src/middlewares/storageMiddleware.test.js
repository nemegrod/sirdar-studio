import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { createNode, setNodeCaption } from '../actions/graph';
import { Base64 } from 'js-base64';
import { renameDiagram } from '../actions/diagramName';
import {
  closeOpenFailedMessage,
  newLocalStorageDiagram,
  openRecentFile,
  saveAsNewDiagram,
} from '../actions/storage';
import reducer from '../reducers';
import { emptyGraph, newGraph } from '../model/Graph';
import {
  initRecentStorage,
  recentStorageMiddleware,
} from './recentStorageMiddleware';
import { storageMiddleware } from './storageMiddleware';
import { windowLocationHashMiddleware } from './windowLocationHashMiddleware';
import { viewportMiddleware } from './viewportMiddleware';
import { imageCacheMiddleware } from './imageCacheMiddleware';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});
// Drawing needs a real canvas context, and this test is about storage only.
vi.mock('../selectors', async (importOriginal) => ({
  ...(await importOriginal()),
  getVisualGraph: () => ({ boundingBox: () => null }),
}));

const stored = (fileId) => JSON.parse(localStorage.getItem('GRAPH|' + fileId));
const asJson = (value) => JSON.parse(JSON.stringify(value));
const selection = { entities: [{ entityType: 'node', id: 'n0' }] };

const startApp = () => {
  const store = createStore(
    reducer,
    applyMiddleware(
      thunkMiddleware,
      recentStorageMiddleware,
      storageMiddleware,
      windowLocationHashMiddleware,
      viewportMiddleware,
      imageCacheMiddleware
    )
  );
  store.dispatch(initRecentStorage(store.getState()));
  return store;
};

const expectNewRdfDiagram = (store) => {
  const { graph, rdfLayers, selection } = store.getState();
  expect(asJson(graph.present)).toEqual(asJson(newGraph('RDF')));
  expect(rdfLayers).toEqual({
    shown: { ontology: true, assets: true },
    active: 'assets',
  });
  expect(selection.entities).toEqual([{ entityType: 'node', id: 'n0' }]);
};

const currentId = (store) => store.getState().storage.fileId;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

it('stores a new RDF diagram at a first visit', () => {
  const store = startApp();
  expect(store.getState().storage).toMatchObject({
    mode: 'LOCAL_STORAGE',
    status: 'READY',
  });
  expect(stored(currentId(store))).toEqual({
    graph: asJson(newGraph('RDF')),
    diagramName: 'Untitled graph',
  });
  expectNewRdfDiagram(store);
  expect(window.location.hash).toEqual('#/local/id=' + currentId(store));
});

it('stores an edit after 500 ms and not before', () => {
  const store = startApp();
  store.dispatch(setNodeCaption(selection, 'Camp'));
  expect(store.getState().storage.status).toEqual('PUTTING');
  vi.advanceTimersByTime(499);
  expect(stored(currentId(store)).graph.nodes[0].caption).toEqual('');
  vi.advanceTimersByTime(1);
  expect(stored(currentId(store)).graph.nodes[0].caption).toEqual('Camp');
  expect(store.getState().storage.status).toEqual('READY');
});

it('stores a new name', () => {
  const store = startApp();
  store.dispatch(renameDiagram('Trek'));
  expect(stored(currentId(store)).diagramName).toEqual('Trek');
});

it('saves under a new id and keeps the original, which reopens with the same content', () => {
  const store = startApp();
  store.dispatch(setNodeCaption(selection, 'Camp'));
  vi.advanceTimersByTime(500);
  store.dispatch(renameDiagram('Trek'));
  const originalId = currentId(store);
  const original = stored(originalId);

  store.dispatch(saveAsNewDiagram('Copy of Trek'));
  const copyId = currentId(store);
  expect(copyId).not.toEqual(originalId);
  expect(stored(copyId)).toEqual({ ...original, diagramName: 'Copy of Trek' });

  store.dispatch(setNodeCaption(selection, 'Changed'));
  vi.advanceTimersByTime(500);
  expect(stored(copyId).graph.nodes[0].caption).toEqual('Changed');
  expect(stored(originalId)).toEqual(original);

  const recentEntry = store
    .getState()
    .recentStorage.find((entry) => entry.fileId === originalId);
  store.dispatch(openRecentFile(recentEntry));
  expect(currentId(store)).toEqual(originalId);
  expect(store.getState().diagramName).toEqual('Trek');
  expect(asJson(store.getState().graph.present)).toEqual(original.graph);
});

it('creates another diagram without changing the first', () => {
  const store = startApp();
  const firstId = currentId(store);
  const first = stored(firstId);
  store.dispatch(newLocalStorageDiagram('LPG'));
  expect(currentId(store)).not.toEqual(firstId);
  expect(stored(firstId)).toEqual(first);
  expect(stored(currentId(store)).graph).toEqual(asJson(emptyGraph()));
});

it('opens a stored LPG diagram at startup with nothing selected and Ontology active', () => {
  const first = startApp();
  first.dispatch(newLocalStorageDiagram('LPG'));
  first.dispatch(setNodeCaption(selection, 'Camp'));
  vi.advanceTimersByTime(500);
  const id = currentId(first);
  const before = stored(id);

  window.location.hash = '';
  const store = startApp();
  expect(currentId(store)).toEqual(id);
  expect(asJson(store.getState().graph.present)).toEqual(before.graph);
  expect(stored(id)).toEqual(before);
  expect(store.getState().rdfLayers.active).toEqual('ontology');
  expect(store.getState().selection.entities).toEqual([]);
});

it('opens an id without a stored diagram as an empty LPG diagram', () => {
  window.location.hash = '#/local/id=missing';
  const store = startApp();
  vi.advanceTimersByTime(500);
  expect(store.getState().storage).toEqual({
    mode: 'LOCAL_STORAGE',
    status: 'READY',
    fileId: 'missing',
  });
  expect(asJson(store.getState().graph.present)).toEqual(asJson(emptyGraph()));
  expect(store.getState().diagramName).toEqual('Untitled graph');
});

it('stores an RDF diagram, keeps its additions in a copy and opens it again', () => {
  const store = startApp();
  store.dispatch(newLocalStorageDiagram('RDF'));
  expect(stored(currentId(store)).graph).toMatchObject({
    notation: 'RDF',
    rdf: { baseIri: 'http://example.org/', prefixes: [], objectProperties: [] },
    // The individual of a new RDF diagram (FR-037)
    nodes: [{ caption: '', layer: 'assets' }],
  });

  store.dispatch(createNode());
  store.dispatch({
    category: 'GRAPH',
    type: 'SET_PREFIX',
    oldPrefix: null,
    prefix: 'ex',
    namespace: 'http://ex.org/',
  });
  vi.advanceTimersByTime(500);
  const rdfId = currentId(store);
  const original = stored(rdfId);
  expect(original.graph.nodes.map(({ layer }) => layer)).toEqual([
    'assets',
    'assets',
  ]);
  expect(original.graph.rdf.prefixes).toEqual([
    { prefix: 'ex', namespace: 'http://ex.org/' },
  ]);

  store.dispatch(saveAsNewDiagram('Copy'));
  expect(stored(currentId(store)).graph).toEqual(original.graph);

  window.location.hash = '#/local/id=' + rdfId;
  const reloaded = startApp();
  expect(asJson(reloaded.getState().graph.present)).toEqual(original.graph);
});

it('opens a new RDF diagram for an address with refused content', () => {
  const data = { notation: 'UML', nodes: [], relationships: [] };
  window.location.hash = '#/import/json=' + Base64.encode(JSON.stringify(data));
  const store = startApp();
  expectNewRdfDiagram(store);
});

it('loses nothing of an RDF diagram through address, autosave, reopen, Save As and reload', () => {
  const rdfNode = (id, caption, layer, properties = {}) => ({
    id,
    position: { x: Number(id.slice(1)) * 200, y: 0 },
    caption,
    labels: [],
    properties,
    style: { radius: 60 },
    layer,
  });
  const link = (id, fromId, toId, type) => ({
    id,
    fromId,
    toId,
    type,
    properties: {},
    style: {},
  });
  const file = {
    notation: 'RDF',
    rdf: {
      baseIri: 'http://zoo.org/ns#',
      prefixes: [{ prefix: 'ex', namespace: 'http://ex.org/' }],
      objectProperties: [
        {
          name: 'ex:eats',
          functional: true,
          transitive: false,
          symmetric: true,
          subPropertyOf: 'ex:likes',
          inverseOf: 'ex:eatenBy',
        },
      ],
      followsClassStyle: true,
      nodeLabels: true,
    },
    nodes: [
      rdfNode('n0', 'Dog', 'ontology', { name: 'xsd:string' }),
      rdfNode('n1', 'Rex', 'assets', { name: '"Rex"@sv' }),
      rdfNode('n2', 'Eva', 'assets'),
    ],
    relationships: [
      { ...link('n0', 'n1', 'n0', 'rdf:type'), unfollowed: ['radius'] },
      link('n1', 'n1', 'n2', 'ex:eats'),
    ],
    style: asJson(emptyGraph().style),
  };
  window.location.hash = '#/import/json=' + Base64.encode(JSON.stringify(file));

  const store = startApp();
  vi.advanceTimersByTime(500);
  const originalId = currentId(store);
  expect(stored(originalId).graph).toEqual(file);

  store.dispatch(setNodeCaption(selection, 'Hound'));
  vi.advanceTimersByTime(500);
  const original = stored(originalId);
  const edited = asJson(file);
  edited.nodes[0].caption = 'Hound';
  expect(original.graph).toEqual(edited);

  store.dispatch(saveAsNewDiagram('Copy'));
  const copyId = currentId(store);
  expect(copyId).not.toEqual(originalId);
  expect(stored(copyId).graph).toEqual(edited);

  store.dispatch(
    openRecentFile(
      store
        .getState()
        .recentStorage.find((entry) => entry.fileId === originalId)
    )
  );
  expect(currentId(store)).toEqual(originalId);
  expect(asJson(store.getState().graph.present)).toEqual(edited);

  window.location.hash = '#/local/id=' + copyId;
  const reloaded = startApp();
  expect(asJson(reloaded.getState().graph.present)).toEqual(edited);
});

it('opens a diagram saved by the imported version and adds no field to it', () => {
  const saved = {
    diagramName: 'Old',
    graph: {
      nodes: [
        {
          id: 'n0',
          position: { x: 10, y: 20 },
          caption: 'Camp',
          labels: ['Place'],
          properties: { altitude: '3440' },
          style: {},
        },
      ],
      relationships: [],
      style: asJson(emptyGraph().style),
    },
  };
  localStorage.setItem('GRAPH|old', JSON.stringify(saved));
  window.location.hash = '#/local/id=old';
  const store = startApp();
  expect(asJson(store.getState().graph.present)).toEqual(saved.graph);

  store.dispatch(setNodeCaption(selection, 'Top'));
  vi.advanceTimersByTime(500);
  const expected = asJson(saved);
  expected.graph.nodes[0].caption = 'Top';
  expect(stored('old')).toEqual(expected);
});

describe('when the storage is full', () => {
  const fullStorage = (error) =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw error ?? new DOMException('full', 'QuotaExceededError');
    });
  const state = (store) => store.getState().storage;
  const failed = { status: 'FAILED', saveFailed: true };

  afterEach(() => vi.restoreAllMocks());

  it('reports a failed autosave, keeps the earlier copy and recovers at a later save', () => {
    const store = startApp();
    const before = stored(currentId(store));
    const full = fullStorage();

    store.dispatch(setNodeCaption(selection, 'Camp'));
    vi.advanceTimersByTime(500);
    expect(state(store)).toMatchObject(failed);
    expect(store.getState().graph.present.nodes[0].caption).toEqual('Camp');
    expect(stored(currentId(store))).toEqual(before);

    // The message stays while the next attempt waits
    store.dispatch(setNodeCaption(selection, 'Top'));
    expect(state(store)).toMatchObject({
      status: 'PUTTING',
      saveFailed: true,
    });

    full.mockRestore();
    vi.advanceTimersByTime(500);
    expect(state(store).status).toEqual('READY');
    expect(state(store).saveFailed).toBeFalsy();
    expect(stored(currentId(store)).graph.nodes[0].caption).toEqual('Top');
  });

  it('reports a failed rename, and a rename that works removes it', () => {
    const store = startApp();
    const full = fullStorage();
    store.dispatch(renameDiagram('Trek'));
    expect(state(store)).toMatchObject(failed);
    expect(stored(currentId(store)).diagramName).toEqual('Untitled graph');

    full.mockRestore();
    store.dispatch(renameDiagram('Trek 2'));
    expect(state(store).status).toEqual('READY');
    expect(state(store).saveFailed).toBeFalsy();
  });

  it.each([
    ['a new diagram', () => newLocalStorageDiagram('LPG')],
    ['Save As', () => saveAsNewDiagram('Copy')],
  ])('reports %s that cannot be stored and keeps it open', (_, create) => {
    const store = startApp();
    const firstId = currentId(store);
    const first = stored(firstId);
    fullStorage();

    store.dispatch(create());
    expect(currentId(store)).not.toEqual(firstId);
    expect(state(store)).toMatchObject(failed);
    expect(stored(currentId(store))).toBeNull();
    expect(stored(firstId)).toEqual(first);
  });

  it('does not catch another error', () => {
    const store = startApp();
    fullStorage(new DOMException('blocked', 'SecurityError'));
    expect(() => store.dispatch(renameDiagram('Trek'))).toThrow('blocked');
    expect(state(store).saveFailed).toBeFalsy();
  });

  it('does not mark the next diagram when the delayed save of the one that was left fails', () => {
    const store = startApp();
    const leftId = currentId(store);
    store.dispatch(setNodeCaption(selection, 'Camp'));
    // Only the diagram that is left no longer fits
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      key,
      value
    ) {
      if (key === 'GRAPH|' + leftId) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      setItem.call(this, key, value);
    });

    store.dispatch(newLocalStorageDiagram('LPG'));
    vi.advanceTimersByTime(500);
    expect(stored(leftId).graph.nodes[0].caption).toEqual('');
    expect(state(store).status).toEqual('READY');
    expect(state(store).saveFailed).toBeFalsy();
  });
});

describe('a shared address that does not fit', () => {
  const shared = {
    diagramName: 'Shared',
    graph: {
      nodes: [{ id: 'n0', position: { x: 0, y: 0 }, caption: 'Shared' }],
      relationships: [],
      style: {},
    },
  };
  const address = () =>
    '#/import/json=' + Base64.encode(JSON.stringify(shared));
  const state = (store) => store.getState().storage;
  // Everything whose key or content matches does not fit
  const noRoomFor = (matches) => {
    const setItem = Storage.prototype.setItem;
    return vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (key, value) {
        if (matches(key, value)) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        setItem.call(this, key, value);
      });
  };

  afterEach(() => vi.restoreAllMocks());

  it('gives a new RDF diagram and the message, which a save keeps', () => {
    localStorage.setItem('GRAPH|old', 'kept');
    window.location.hash = address();
    noRoomFor((key, value) => value.includes('Shared'));
    const store = startApp();
    vi.advanceTimersByTime(500);

    expect(state(store).openFailed).toBe(true);
    expect(state(store).saveFailed).toBeFalsy();
    expect(state(store).status).toEqual('READY');
    expectNewRdfDiagram(store);
    expect(store.getState().diagramName).toEqual('Untitled graph');
    expect(stored(currentId(store)).diagramName).toEqual('Untitled graph');
    expect(localStorage.getItem('GRAPH|old')).toEqual('kept');

    store.dispatch(setNodeCaption(selection, 'Camp'));
    vi.advanceTimersByTime(500);
    expect(stored(currentId(store)).graph.nodes[0].caption).toEqual('Camp');
    expect(state(store).openFailed).toBe(true);
  });

  it.each([
    ['its close button', () => closeOpenFailedMessage()],
    ['a new diagram', () => newLocalStorageDiagram('LPG')],
    [
      'a recent diagram',
      () => openRecentFile({ mode: 'LOCAL_STORAGE', fileId: 'recent' }),
    ],
    ['"Save As"', () => saveAsNewDiagram('Copy')],
  ])('loses the message at %s', (_, choose) => {
    window.location.hash = address();
    noRoomFor((key, value) => value.includes('Shared'));
    const store = startApp();
    expect(state(store).openFailed).toBe(true);
    store.dispatch(choose());
    expect(state(store).openFailed).toBeFalsy();
  });

  it('gives both messages when the new diagram does not fit either', () => {
    window.location.hash = address();
    const full = noRoomFor(() => true);
    const store = startApp();

    expect(state(store)).toMatchObject({
      openFailed: true,
      saveFailed: true,
      status: 'FAILED',
    });
    expectNewRdfDiagram(store);
    expect(window.location.hash).toEqual(address());

    full.mockRestore();
    store.dispatch(setNodeCaption(selection, 'Camp'));
    vi.advanceTimersByTime(500);
    expect(state(store).saveFailed).toBeFalsy();
    expect(state(store).openFailed).toBe(true);
  });

  it.each([
    ['a shared address that fits', () => address()],
    ['an address that cannot be read', () => '#/import/json=%%%'],
    [
      'older app data that does not fit',
      () => {
        localStorage.setItem(
          'sirdar-studio.appData',
          JSON.stringify({ graph: shared.graph, diagramName: 'Shared' })
        );
        noRoomFor((key, value) => value.includes('Shared'));
        return '#/local';
      },
    ],
  ])('shows no message for %s', (_, prepare) => {
    window.location.hash = prepare();
    const store = startApp();
    expect(state(store).openFailed).toBeFalsy();
  });
});
