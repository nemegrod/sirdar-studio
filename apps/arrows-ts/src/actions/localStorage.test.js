import {
  loadFavoriteExportFormat,
  loadLegacyAppData,
  loadRecentlyAccessedDiagrams,
  moveOldKeys,
  retrieveHelpDismissed,
  saveFavoriteExportFormat,
  saveRecentlyAccessedDiagrams,
} from './localStorage';

const oldKey = (name) => 'neo4j-arrows-app.' + name;
const newKey = (name) => 'sirdar-studio.' + name;
const recent = 'recentlyAccessedDiagrams';
const names = [
  'helpDismissed',
  'favoriteExportFormat',
  'favoriteExportTab',
  recent,
  'appData',
];

const entry = (fileId, timestamp, diagramName = 'Diagram ' + fileId) => ({
  mode: 'LOCAL_STORAGE',
  fileId,
  diagramName,
  timestamp,
});
const entries = [entry('two', 2), entry('one', 1)];
const values = {
  helpDismissed: 'true',
  favoriteExportFormat: '"svg"',
  favoriteExportTab: '3',
  [recent]: JSON.stringify(entries),
  // With white space, which shows that the text is not written anew
  appData: '{ "nodes": [], "relationships": [], "style": {} }',
};
const graphs = { 'GRAPH|one': '{"invented":1}', 'GRAPH|two': 'not JSON' };

const allStored = () => ({ ...localStorage });
const store = (content) =>
  Object.entries(content).forEach(([key, text]) =>
    localStorage.setItem(key, text)
  );
const under = (key) =>
  Object.fromEntries(names.map((name) => [key(name), values[name]]));
const setItem = Storage.prototype.setItem;
const failWhen = (matches) =>
  vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(function (key, value) {
      if (matches(key)) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
const expectUsed = () => {
  expect(retrieveHelpDismissed()).toBe(true);
  expect(loadFavoriteExportFormat()).toBe('svg');
  expect(loadRecentlyAccessedDiagrams()).toEqual(entries);
  expect(loadLegacyAppData()).toEqual(JSON.parse(values.appData));
};

beforeEach(() => {
  localStorage.clear();
  store(graphs);
});
afterEach(() => vi.restoreAllMocks());

it('moves everything unchanged, deletes the connection parameters and leaves the diagrams', () => {
  store(under(oldKey));
  localStorage.setItem(
    oldKey('rememberedConnectionParameters'),
    '{"username":"invented"}'
  );
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...under(newKey) });
  expectUsed();
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...under(newKey) });
});

it('uses the old content while the storage is full, and moves it later', () => {
  store(under(oldKey));
  const full = failWhen(() => true);
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...under(oldKey) });
  expectUsed();
  full.mockRestore();
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...under(newKey) });
});

it('moves what fits, also when the older app data does not', () => {
  store(under(oldKey));
  failWhen((key) => key === newKey('appData'));
  moveOldKeys();
  const { [newKey('appData')]: appData, ...rest } = under(newKey);
  expect(allStored()).toEqual({
    ...graphs,
    ...rest,
    [oldKey('appData')]: appData,
  });
  expectUsed();
});

it('keeps the old key if the new one does not get the content', () => {
  store(under(oldKey));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...under(oldKey) });
});

it('keeps what the user changes after a move that failed', () => {
  store(under(oldKey));
  const full = failWhen(() => true);
  moveOldKeys();
  full.mockRestore();
  saveFavoriteExportFormat('json');
  const changed = [entry('one', 3, 'Renamed'), entries[0]];
  saveRecentlyAccessedDiagrams(changed);
  const expectChanged = () => {
    expect(loadFavoriteExportFormat()).toBe('json');
    expect(loadRecentlyAccessedDiagrams()).toEqual(changed);
  };
  expectChanged();
  moveOldKeys();
  expectChanged();
  expect(Object.keys(allStored()).filter((k) => k.startsWith('neo4j'))).toEqual(
    []
  );
});

it('merges two recent lists, each diagram once and the latest first', () => {
  const merged = [entry('old', 4), entry('one', 3, 'Renamed'), entry('two', 2)];
  store({
    [newKey(recent)]: JSON.stringify([merged[1], merged[2]]),
    [oldKey(recent)]: JSON.stringify([merged[0], entry('one', 1)]),
  });
  const full = failWhen(() => true);
  moveOldKeys();
  expect(loadRecentlyAccessedDiagrams()).toEqual(merged);
  expect(localStorage.getItem(oldKey(recent))).not.toBeNull();
  full.mockRestore();
  moveOldKeys();
  expect(JSON.parse(localStorage.getItem(newKey(recent)))).toEqual(merged);
  expect(localStorage.getItem(oldKey(recent))).toBeNull();
});

it('starts with old content that cannot be read, and does not delete it', () => {
  const unreadable = Object.fromEntries(
    names.map((name) => [oldKey(name), '{broken'])
  );
  store(unreadable);
  moveOldKeys();
  expect(allStored()).toEqual({ ...graphs, ...unreadable });
  expect(retrieveHelpDismissed()).toBe(false);
  expect(loadFavoriteExportFormat()).toBeUndefined();
  expect(loadRecentlyAccessedDiagrams()).toEqual([]);
  expect(loadLegacyAppData()).toBeFalsy();
});
