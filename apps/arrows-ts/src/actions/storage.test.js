import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { ActionTypes as UndoActionTypes } from 'redux-undo';
import { hideUnsavedChangesDialog } from './applicationDialogs';
import { setNodeCaption } from './graph';
import {
  getFileFromLocalStorage,
  newLocalStorageDiagram,
  openRecentFile,
  performOpen,
  pickDiagram,
  saveAsNewDiagram,
} from './storage';
import reducer from '../reducers';
import {
  initRecentStorage,
  recentStorageMiddleware,
} from '../middlewares/recentStorageMiddleware';
import { storageMiddleware } from '../middlewares/storageMiddleware';
import { windowLocationHashMiddleware } from '../middlewares/windowLocationHashMiddleware';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const selection = { entities: [{ entityType: 'node', id: 'n0' }] };
const storedKeys = () =>
  Object.fromEntries(
    Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])
  );
const caption = (store) => store.getState().graph.present.nodes[0]?.caption;
const currentId = (store) => store.getState().storage.fileId;
const question = (store) => store.getState().applicationDialogs.unsavedChanges;

const fullStorage = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

/** Two stored diagrams, "First" and the open one, "Second". */
const startApp = () => {
  const actions = [];
  const store = createStore(
    reducer,
    applyMiddleware(
      thunkMiddleware,
      () => (next) => (action) => {
        actions.push(action.type);
        return next(action);
      },
      recentStorageMiddleware,
      storageMiddleware,
      windowLocationHashMiddleware
    )
  );
  store.dispatch(initRecentStorage(store.getState()));
  store.dispatch(setNodeCaption(selection, 'First'));
  vi.advanceTimersByTime(500);
  const firstId = currentId(store);
  store.dispatch(newLocalStorageDiagram('LPG'));
  store.dispatch(setNodeCaption(selection, 'Second'));
  vi.advanceTimersByTime(500);
  return { store, actions, firstId };
};

/** The same, with a latest change that could not be saved. */
const startUnsaved = () => {
  const app = startApp();
  const full = fullStorage();
  app.store.dispatch(setNodeCaption(selection, 'Unsaved'));
  vi.advanceTimersByTime(500);
  app.actions.length = 0;
  return { ...app, full };
};

const recentEntry = (store, fileId) =>
  store.getState().recentStorage.find((entry) => entry.fileId === fileId);

// The three ways of LLD 5.01
const ways = [
  [
    '"Create" for a new diagram',
    () => newLocalStorageDiagram('LPG'),
    () => ({ open: 'new', notation: 'LPG' }),
  ],
  [
    'a recent diagram',
    (store, firstId) => openRecentFile(recentEntry(store, firstId)),
    (firstId) => ({ open: 'stored', fileId: firstId }),
  ],
  [
    '"Open" in the browse dialog',
    (store, firstId) => getFileFromLocalStorage(firstId),
    (firstId) => ({ open: 'stored', fileId: firstId }),
  ],
];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe('while the latest changes are not saved', () => {
  it.each(ways)('asks at %s and changes nothing', (_, choose, target) => {
    const { store, actions, firstId, full } = startUnsaved();
    // Space is free again, so anything that would be stored now would show
    full.mockRestore();
    const before = store.getState();
    const keys = storedKeys();
    if (_ === '"Open" in the browse dialog') {
      store.dispatch(pickDiagram('LOCAL_STORAGE'));
      actions.length = 0;
    }

    store.dispatch(choose(store, firstId));
    vi.advanceTimersByTime(500);

    const after = store.getState();
    expect(question(store)).toMatchObject(target(firstId));
    expect(after.graph).toBe(before.graph);
    expect(after.diagramName).toEqual(before.diagramName);
    expect(after.storage).toMatchObject({
      fileId: before.storage.fileId,
      status: 'FAILED',
      saveFailed: true,
    });
    expect(actions).not.toContain(UndoActionTypes.CLEAR_HISTORY);
    expect(storedKeys()).toEqual(keys);
  });

  it('keeps the diagram and its change after "Cancel"', () => {
    const { store, firstId } = startUnsaved();
    const openId = currentId(store);
    store.dispatch(getFileFromLocalStorage(firstId));
    store.dispatch(hideUnsavedChangesDialog());
    expect(question(store)).toBeNull();
    expect(currentId(store)).toEqual(openId);
    expect(caption(store)).toEqual('Unsaved');
    expect(store.getState().storage.saveFailed).toBe(true);
  });

  // "Continue without saving" as the dialog does it
  const goOn = (store) => {
    store.dispatch(performOpen(question(store)));
    store.dispatch(hideUnsavedChangesDialog());
  };

  it.each([
    ['a recent diagram', ways[1][1]],
    ['the browse dialog', ways[2][1]],
  ])(
    'opens the chosen diagram of %s after "Continue without saving", with the storage still full',
    (_, choose) => {
      const { store, firstId } = startUnsaved();
      const openId = currentId(store);
      const earlier = localStorage.getItem('GRAPH|' + openId);

      store.dispatch(choose(store, firstId));
      goOn(store);

      expect(question(store)).toBeNull();
      expect(currentId(store)).toEqual(firstId);
      expect(caption(store)).toEqual('First');
      expect(store.getState().storage.saveFailed).toBeFalsy();
      expect(localStorage.getItem('GRAPH|' + openId)).toEqual(earlier);
    }
  );

  it('creates the new diagram after "Continue without saving" and keeps the earlier copy', () => {
    const { store, full } = startUnsaved();
    const openId = currentId(store);
    const earlier = localStorage.getItem('GRAPH|' + openId);
    store.dispatch(newLocalStorageDiagram('RDF'));
    full.mockRestore();
    goOn(store);
    expect(currentId(store)).not.toEqual(openId);
    expect(store.getState().graph.present.notation).toEqual('RDF');
    expect(store.getState().storage.saveFailed).toBeFalsy();
    expect(localStorage.getItem('GRAPH|' + openId)).toEqual(earlier);
  });

  it('keeps the first question when a second choice arrives', () => {
    const { store, firstId } = startUnsaved();
    store.dispatch(getFileFromLocalStorage(firstId));
    store.dispatch(newLocalStorageDiagram('LPG'));
    expect(question(store)).toEqual({ open: 'stored', fileId: firstId });
  });

  it('does not ask at "Save As", whose copy keeps the change', () => {
    const { store, full } = startUnsaved();
    full.mockRestore();
    store.dispatch(saveAsNewDiagram('Copy'));
    expect(question(store)).toBeNull();
    expect(caption(store)).toEqual('Unsaved');
    expect(
      JSON.parse(localStorage.getItem('GRAPH|' + currentId(store))).graph
        .nodes[0].caption
    ).toEqual('Unsaved');
    expect(store.getState().storage.saveFailed).toBeFalsy();
  });
});

describe('when saving works', () => {
  it.each(ways)('does not ask at %s', (_, choose) => {
    const { store, firstId } = startApp();
    const openId = currentId(store);
    store.dispatch(choose(store, firstId));
    expect(question(store)).toBeNull();
    expect(currentId(store)).not.toEqual(openId);
  });

  it('does not ask after a later save has worked', () => {
    const { store, firstId, full } = startUnsaved();
    full.mockRestore();
    store.dispatch(setNodeCaption(selection, 'Saved again'));
    vi.advanceTimersByTime(500);
    store.dispatch(getFileFromLocalStorage(firstId));
    expect(question(store)).toBeNull();
    expect(currentId(store)).toEqual(firstId);
  });
});
