import { Base64 } from 'js-base64';
import storage from './storage';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const recentKey = 'sirdar-studio.recentlyAccessedDiagrams';
const legacyKey = 'sirdar-studio.appData';

const graph = (caption) => ({
  nodes: [
    {
      id: 'n0',
      position: { x: 0, y: 0 },
      caption,
      labels: [],
      properties: {},
      style: {},
    },
  ],
  relationships: [],
  style: {},
});

const entry = (mode, fileId) => ({
  mode,
  fileId,
  diagramName: 'Diagram ' + fileId,
  timestamp: 1,
});
const driveEntry = entry('GOOGLE_DRIVE', 'invented-drive');
const databaseEntry = { ...entry('DATABASE'), fileId: undefined };
const localEntry = entry('LOCAL_STORAGE', 'local-1');
const olderLocalEntry = entry('LOCAL_STORAGE', 'local-2');

const graphEntries = () =>
  Object.fromEntries(
    Object.keys(localStorage)
      .filter((key) => key.startsWith('GRAPH|'))
      .map((key) => [key, localStorage.getItem(key)])
  );

let graphsBefore;

const start = (hash, recent) => {
  window.location.hash = hash;
  if (recent) {
    localStorage.setItem(recentKey, JSON.stringify(recent));
  }
  return storage(undefined, { type: '@@INIT' });
};

const expectNewDiagram = (state) => {
  expect(state).toEqual({
    mode: 'LOCAL_STORAGE',
    status: 'POST',
    fileId: expect.stringMatching(/^.{20}$/),
  });
};

const expectStoredDiagram = (state, caption, diagramName) => {
  expect(state).toEqual({
    mode: 'LOCAL_STORAGE',
    status: 'GET',
    fileId: expect.stringMatching(/^.{20}$/),
  });
  const stored = JSON.parse(localStorage.getItem('GRAPH|' + state.fileId));
  expect(stored.graph.nodes[0].caption).toEqual(caption);
  expect(stored.diagramName).toEqual(diagramName);
};

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  localStorage.setItem(
    'GRAPH|local-1',
    JSON.stringify({ graph: graph('one'), diagramName: 'One' })
  );
  localStorage.setItem(
    'GRAPH|local-2',
    JSON.stringify({ graph: graph('two'), diagramName: 'Two' })
  );
  graphsBefore = graphEntries();
});

afterEach(() => {
  expect(graphEntries()).toMatchObject(graphsBefore);
});

describe('#/import/json=', () => {
  it('stores the diagram under a new id and opens it', () => {
    const json = Base64.encode(
      JSON.stringify({ graph: graph('Åsa'), diagramName: 'Shared' })
    );
    expectStoredDiagram(
      start('#/import/json=' + json, [localEntry]),
      'Åsa',
      'Shared'
    );
  });

  it('creates a new diagram if the address cannot be read', () => {
    vi.spyOn(console, 'log').mockImplementationOnce(() => {});
    expectNewDiagram(start('#/import/json=invented', [localEntry]));
  });
});

describe('#/local', () => {
  it('stores the older app data under a new id and opens it', () => {
    localStorage.setItem(legacyKey, JSON.stringify(graph('old')));
    expectStoredDiagram(
      start('#/local', [localEntry]),
      'old',
      'Untitled graph'
    );
  });

  it('creates a new diagram without older app data', () => {
    expectNewDiagram(start('#/local', [localEntry]));
  });
});

it('#/local/id= opens that id', () => {
  expect(start('#/local/id=local-2', [localEntry])).toEqual({
    mode: 'LOCAL_STORAGE',
    status: 'GET',
    fileId: 'local-2',
  });
});

describe.each(['', '#/googledrive/ids=invented', '#/neo4j'])(
  'address "%s"',
  (hash) => {
    it('opens the latest local diagram', () => {
      expect(start(hash, [localEntry, olderLocalEntry])).toEqual({
        mode: 'LOCAL_STORAGE',
        status: 'GET',
        fileId: 'local-1',
      });
    });

    it.each([
      ['Google Drive', driveEntry],
      ['database', databaseEntry],
    ])('skips a latest entry in %s mode', (_, otherEntry) => {
      expect(start(hash, [otherEntry, olderLocalEntry, localEntry])).toEqual({
        mode: 'LOCAL_STORAGE',
        status: 'GET',
        fileId: 'local-2',
      });
    });

    it.each([
      ['Google Drive', driveEntry],
      ['database', databaseEntry],
    ])(
      'creates a new diagram if there are only entries in %s mode',
      (_, otherEntry) => {
        expectNewDiagram(start(hash, [otherEntry]));
      }
    );

    it('creates a new diagram without a recent list', () => {
      expectNewDiagram(start(hash));
    });
  }
);
