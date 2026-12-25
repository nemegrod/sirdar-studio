import { applyMiddleware, combineReducers, createStore } from 'redux';
import recentStorage from './recentStorage';
import { recentStorageMiddleware } from '../middlewares/recentStorageMiddleware';
import { updateRecentStorage } from '../actions/recentStorage';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const recentKey = 'sirdar-studio.recentlyAccessedDiagrams';
const entry = (mode, fileId) => ({
  mode,
  fileId,
  diagramName: 'Diagram ' + fileId,
  timestamp: 1,
});
const mixedEntries = [
  entry('GOOGLE_DRIVE', 'invented-drive'),
  entry('LOCAL_STORAGE', 'local-1'),
  entry('DATABASE', 'invented-database'),
  entry('LOCAL_STORAGE', 'local-2'),
];

beforeEach(() => {
  localStorage.clear();
});

it('leaves out entries of other modes and keeps the order', () => {
  localStorage.setItem(recentKey, JSON.stringify(mixedEntries));
  expect(recentStorage(undefined, { type: '@@INIT' })).toEqual([
    mixedEntries[1],
    mixedEntries[3],
  ]);
});

it('is empty if the key is missing', () => {
  expect(recentStorage(undefined, { type: '@@INIT' })).toEqual([]);
});

it('saves only local entries at the next update', () => {
  localStorage.setItem(recentKey, JSON.stringify(mixedEntries));
  const store = createStore(
    combineReducers({ recentStorage, storage: (state = {}) => state }),
    applyMiddleware(recentStorageMiddleware)
  );
  store.dispatch(updateRecentStorage('LOCAL_STORAGE', 'local-2', 'Renamed'));
  expect(JSON.parse(localStorage.getItem(recentKey))).toEqual([
    {
      mode: 'LOCAL_STORAGE',
      fileId: 'local-2',
      diagramName: 'Renamed',
      timestamp: expect.any(Number),
    },
    mixedEntries[1],
  ]);
});
