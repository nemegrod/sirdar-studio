import type { Page } from '@playwright/test';
import { Parser } from 'n3';
import {
  clickCanvas,
  dialog,
  expect,
  localEntry,
  menuItem,
  openMenu,
  savedStatus,
  type StoredDiagram,
  test,
} from './fixtures';

// The Turtle import of the dialog and of the canvas (story 25). All names are
// invented.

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
const zooSummary = 'Added: 2 classes, 2 individuals, 4 arrows.';

const classes = (count: number) =>
  head +
  Array.from({ length: count }, (_, i) => `:c${i} a owl:Class .`).join('\n');
const arrows = (count: number) => {
  const size = Math.ceil(Math.sqrt(count));
  return (
    head +
    Array.from(
      { length: count },
      (_, i) => `:a${Math.floor(i / size)} :p :a${i % size} .`
    ).join('\n')
  );
};

// Two nodes at the left and right of the centre, or an empty diagram
const diagram = (notation: 'LPG' | 'RDF', empty = false): StoredDiagram => {
  const rdf = notation === 'RDF';
  const node = (id: string, x: number, caption: string) => ({
    id,
    position: { x, y: 0 },
    caption,
    labels: [],
    properties: {},
    style: {},
    ...(rdf ? { layer: 'ontology' } : {}),
  });
  return {
    diagramName: 'Seeded',
    graph: {
      ...(rdf
        ? {
            notation: 'RDF',
            rdf: { baseIri: EX, prefixes: [], objectProperties: [] },
          }
        : {}),
      nodes: empty ? [] : [node('n0', -150, 'Keeper'), node('n1', 150, 'Cage')],
      relationships: [],
      style: {},
    },
  };
};

type Graph = StoredDiagram['graph'];
type Fixtures = { storedDiagram: () => Promise<StoredDiagram | null> };

const open = async (
  page: Page,
  seed: (
    entries: ReturnType<typeof localEntry>[],
    graphs: Record<string, StoredDiagram>
  ) => Promise<void>,
  notation: 'LPG' | 'RDF' = 'RDF',
  empty = false
) => {
  await seed([localEntry('seeded', 'Seeded')], {
    seeded: diagram(notation, empty),
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
};

const button = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });
const textArea = (page: Page) => dialog(page).locator('textarea');
const openImport = async (page: Page) => {
  await openMenu(page);
  await menuItem(page, 'Import').click();
  await expect(textArea(page)).toBeVisible();
};
const importInDialog = async (page: Page, text: string) => {
  await textArea(page).fill(text);
  await button(page, 'Import').click();
};
const chooseFile = (page: Page, name: string, text: string) =>
  dialog(page)
    .locator('input[type=file]')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const paste = async (page: Page, text: string) => {
  await page.evaluate((text) => navigator.clipboard.writeText(text), text);
  await page.keyboard.press('Control+v');
};
const done = async (page: Page) => {
  await expect(dialog(page)).toContainText('Import finished');
  await expect(button(page, 'Done')).toBeFocused();
  await button(page, 'Done').click();
  await expect(dialog(page)).toHaveCount(0);
};

const captions = (graph?: Graph) => graph?.nodes.map((node) => node.caption);
// An imported node without a label has only its fixed IRI
const iris = (graph?: Graph) =>
  graph?.nodes.map((node) => (node as { iri?: string }).iri);
const nodeCount = (storedDiagram: Fixtures['storedDiagram']) => async () =>
  (await storedDiagram())?.graph.nodes.length;
const expectClear = (graph: Graph) => {
  graph.nodes.forEach((a, i) =>
    graph.nodes.slice(i + 1).forEach((b) => {
      expect(
        Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y)
      ).toBeGreaterThanOrEqual(108);
    })
  );
};

const triples = (text: string) =>
  new Parser({ baseIRI: EX })
    .parse(text)
    .map(({ subject, predicate, object }) =>
      [subject.value, predicate.value, object.value].join(' ')
    );
const exportedTurtle = async (page: Page) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
  await dialog(page)
    .locator('.menu .item')
    .getByText('Turtle', { exact: true })
    .click();
  const text = await dialog(page)
    .getByRole('textbox', { name: 'Turtle' })
    .inputValue();
  await button(page, 'Done').click();
  await expect(dialog(page)).toHaveCount(0);
  return text;
};
const expectExported = async (page: Page, imported: string) => {
  const exported = new Set(triples(await exportedTurtle(page)));
  expect(triples(imported).filter((t) => !exported.has(t))).toEqual([]);
};

test('a .ttl file into an empty diagram: summary, one undo step and export', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, 'RDF', true);
  await openImport(page);
  await expect(dialog(page)).toContainText(
    'RDF as Turtle (.ttl), N-Triples (.nt), TriG (.trig) or N-Quads (.nq), from a file or as pasted text.'
  );
  await expect(dialog(page)).toContainText(
    'RDF is added to this diagram: nothing is removed or replaced. Graph names are not kept.'
  );
  await chooseFile(page, 'zoo.ttl', zoo);
  await expect(textArea(page)).toHaveValue(zoo);
  await button(page, 'Import').click();
  await expect(dialog(page)).toContainText(zooSummary);
  await done(page);
  await expect.poll(nodeCount(storedDiagram)).toBe(4);
  const imported = (await storedDiagram())!.graph;
  expect(iris(imported)?.sort()).toEqual(['Animal', 'Dog', 'rex', 'tom']);
  expectClear(imported);
  await expectExported(page, zoo);

  await openImport(page);
  await chooseFile(page, 'zoo.ttl', zoo);
  await button(page, 'Import').click();
  await expect(dialog(page)).toContainText(
    'The file had nothing new. The diagram is unchanged.'
  );
  await done(page);

  await page.keyboard.press('Control+z');
  await expect.poll(nodeCount(storedDiagram)).toBe(0);
});

test('text in the dialog: a fault changes nothing, then the import goes into the filled diagram', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed);
  const before = (await storedDiagram())!.graph;
  await openImport(page);
  const faulty = `${head}:a :p .`;
  await importInDialog(page, faulty);
  await expect(dialog(page)).toContainText('Unable to import');
  await expect(dialog(page)).toContainText(
    'Line 4: the text cannot be read as Turtle. Nothing was imported.'
  );
  await expect(textArea(page)).toHaveValue(faulty);
  await expect(textArea(page)).toBeFocused();
  expect((await storedDiagram())!.graph).toEqual(before);

  const disagreeing = `${head}
:A a owl:Class . :B a owl:Class . :C a owl:Class .
:p a owl:ObjectProperty ; rdfs:domain :A , :C ; rdfs:range :B .`;
  await importInDialog(page, disagreeing);
  await expect(dialog(page)).toContainText(
    'Added: 3 classes, 0 individuals, 2 arrows.'
  );
  await expect(dialog(page)).toContainText('1 warning');
  await done(page);
  await expect.poll(nodeCount(storedDiagram)).toBe(5);
  const after = (await storedDiagram())!.graph;
  expect(after.nodes.slice(0, 2).map((n) => n.position)).toEqual(
    before.nodes.map((n) => n.position)
  );
  expectClear(after);
  expect(after.relationships.map((r) => r.type)).toEqual(['p', 'p']);
  await expectExported(page, disagreeing);

  await page.keyboard.press('Control+z');
  await expect.poll(nodeCount(storedDiagram)).toBe(2);
});

test('Ctrl+V on an RDF canvas: Turtle is imported, other content works as before', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed);
  await paste(page, zoo);
  await expect(dialog(page)).toContainText(zooSummary);
  await done(page);
  await expect(page.locator('body')).toBeFocused();
  await expect.poll(nodeCount(storedDiagram)).toBe(6);
  await expectExported(page, zoo);
  await page.keyboard.press('Control+z');
  await expect.poll(nodeCount(storedDiagram)).toBe(2);

  await paste(page, 'Camp\nRidge');
  await expect.poll(nodeCount(storedDiagram)).toBe(4);
  await paste(page, `${head}:a :p .`);
  await expect.poll(nodeCount(storedDiagram)).toBe(8);
  await expect(dialog(page)).toHaveCount(0);

  const json = {
    ...diagram('RDF').graph,
    nodes: [{ ...diagram('RDF').graph.nodes[0], caption: 'FromJson' }],
  };
  await paste(page, JSON.stringify(json));
  await expect.poll(nodeCount(storedDiagram)).toBe(9);

  // Nodes copied in the app
  await clickCanvas(page, 0, 250);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('"nodes"');
  await page.keyboard.press('Control+v');
  await expect.poll(nodeCount(storedDiagram)).toBe(18);
  await expect(dialog(page)).toHaveCount(0);
});

test('an LPG diagram refuses Turtle in the dialog and pastes as before', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, 'LPG');
  const before = (await storedDiagram())!.graph;
  await openImport(page);
  await importInDialog(page, zoo);
  await expect(dialog(page)).toContainText(
    'RDF data can only be imported into an RDF diagram. Nothing was imported. Create an RDF diagram with New, then import into it.'
  );
  await expect(textArea(page)).toBeFocused();
  expect((await storedDiagram())!.graph).toEqual(before);
  await button(page, 'Cancel').click();

  await paste(page, ':a :p :b .\n:c :p :d .');
  await expect.poll(nodeCount(storedDiagram)).toBe(4);
  expect(captions((await storedDiagram())!.graph)?.slice(2)).toEqual([
    ':a :p :b .',
    ':c :p :d .',
  ]);
  await expect(dialog(page)).toHaveCount(0);
});

test('the question in the dialog: focus, Back, Escape, a click outside and Import', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed);
  const before = (await storedDiagram())!.graph;
  const text = classes(301);
  await openImport(page);
  await importInDialog(page, text);

  const asked = async () => {
    await expect(dialog(page)).toContainText(
      'This import adds 301 new nodes and 0 new arrows. The app asks above 300 nodes or 1,000 arrows. Nothing has changed yet.'
    );
    await expect(button(page, 'Back')).toBeFocused();
  };
  const backInForm = async () => {
    await expect(textArea(page)).toHaveValue(text);
    await expect(textArea(page)).toBeFocused();
    expect((await storedDiagram())!.graph).toEqual(before);
  };

  await asked();
  await button(page, 'Back').click();
  await backInForm();

  await button(page, 'Import').click();
  await asked();
  await page.keyboard.press('Escape');
  await backInForm();

  await button(page, 'Import').click();
  await asked();
  await page.mouse.click(20, 700);
  await backInForm();

  await button(page, 'Import').click();
  await asked();
  expect((await storedDiagram())!.graph).toEqual(before);
  await button(page, 'Import').click();
  await expect(dialog(page)).toContainText(
    'Added: 301 classes, 0 individuals, 0 arrows.'
  );
  await done(page);
  await expect.poll(nodeCount(storedDiagram)).toBe(303);
  await page.keyboard.press('Control+z');
  await expect.poll(nodeCount(storedDiagram)).toBe(2);
});

test('the question on the canvas: focus, Cancel by key and click, and Import', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed);
  const before = (await storedDiagram())!.graph;
  const text = arrows(1001);
  const ask = async () => {
    await paste(page, text);
    await expect(dialog(page)).toContainText(
      'This import adds 32 new nodes and 1,001 new arrows.'
    );
    await expect(button(page, 'Cancel')).toBeFocused();
  };
  const unchanged = async () => {
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('body')).toBeFocused();
    expect((await storedDiagram())!.graph).toEqual(before);
  };

  await ask();
  await page.keyboard.press('Enter');
  await unchanged();
  await ask();
  await page.keyboard.press('Escape');
  await unchanged();
  await ask();
  await page.mouse.click(20, 700);
  await unchanged();

  await ask();
  await button(page, 'Import').click();
  await expect(dialog(page)).toContainText('1,001 arrows.');
  await done(page);
  await expect.poll(nodeCount(storedDiagram)).toBe(34);
});

test('more than 2 MB is refused for a file and for a paste', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed);
  const before = (await storedDiagram())!.graph;
  const large = head + '# '.repeat(1024 * 1024);

  await openImport(page);
  await chooseFile(page, 'large.ttl', large);
  await expect(dialog(page)).toContainText(
    'An RDF import can be at most 2 MB, and this is larger. Nothing was imported.'
  );
  await expect(textArea(page)).toBeFocused();
  await expect(textArea(page)).toHaveValue('');
  await button(page, 'Cancel').click();

  await paste(page, large);
  await expect(dialog(page)).toContainText('Unable to paste');
  await expect(dialog(page)).toContainText('Nothing was pasted.');
  await expect(button(page, 'OK')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('body')).toBeFocused();
  expect((await storedDiagram())!.graph).toEqual(before);
});

test('the view is fitted for a first import and stays once the user has placed it', async ({
  page,
  seed,
}) => {
  await open(page, seed, 'RDF', true);
  const canvas = page.locator('canvas');
  const scale = async () => Number(await canvas.getAttribute('data-scale'));
  await openImport(page);
  await importInDialog(page, classes(100));
  await done(page);
  const fitted = await scale();
  expect(fitted).toBeLessThan(1);

  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const placed = await scale();
  expect(placed).toBeGreaterThan(fitted);

  await paste(page, classes(160));
  await expect(dialog(page)).toContainText('Added: 60 classes');
  await done(page);
  expect(await scale()).toBe(placed);
});

test('a full storage after an import shows the message', async ({
  page,
  seed,
}) => {
  await open(page, seed);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await openImport(page);
  await importInDialog(page, zoo);
  await done(page);
  await expect(page.getByRole('alert')).toContainText(
    "The browser's storage is full, so your latest changes are not saved."
  );
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
});

test('the summary names hidden statements, renamed prefixes and the arrow limit', async ({
  page,
  seed,
}) => {
  await open(page, seed);
  await openImport(page);
  await importInDialog(
    page,
    `${head}@prefix ex: <${EX}one/> .
ex:A a owl:Class ; rdfs:label "A"@en , "Ett"@sv , "Un"@fr .`
  );
  await done(page);

  const list = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => `:${prefix}${i}`).join(' ');
  await openImport(page);
  await importInDialog(
    page,
    `${head}@prefix ex: <${EX}two/> .
ex:B a owl:Class .
:p a owl:ObjectProperty ;
  rdfs:domain [ owl:unionOf ( ${list('d', 251)} ) ] ;
  rdfs:range [ owl:unionOf ( ${list('r', 200)} ) ] .`
  );
  await expect(dialog(page)).toContainText(
    'Added: 1 class, 0 individuals, 0 arrows.'
  );
  await expect(dialog(page)).toContainText(
    /[\d,]+ statements are kept as hidden content, since the drawing cannot express them\./
  );
  await expect(dialog(page)).toContainText(
    'Some of the hidden statements are domains and ranges that could have been drawn: one import draws at most 50,000 arrows from domains and ranges.'
  );
  await expect(dialog(page)).toContainText(
    "The file's prefix “ex” is “ex2” here."
  );
  await done(page);
});

// One named graph for each statement, as a tool that exports TriG writes it
const trig = `${head}
:s1 { :s1 a :EntityStatement ; :about :acme ; :name _:name ; :source _:source . }
:s2 { :s2 a :EntityStatement ; :about :birch ; :source _:source . }
:s3 { :acme :owns :birch . }
:s4 { :acme :owns :birch . }
_:name :fullName "Acme Holdings"@en .
_:source :type "register" .
`;

test('a .trig file and pasted TriG: the statements of all graphs, without graph names', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, 'RDF', true);
  await openImport(page);
  await expect(dialog(page)).toContainText(
    'TriG (.trig) or N-Quads (.nq), from a file or as pasted text.'
  );
  await chooseFile(page, 'owners.trig', trig);
  await expect(textArea(page)).toHaveValue(trig);
  await button(page, 'Import').click();
  await expect(dialog(page)).toContainText('Added:');
  await done(page);
  await expect
    .poll(async () => iris((await storedDiagram())?.graph))
    .toEqual(expect.arrayContaining(['s1', 's2', 'acme', 'birch']));
  const count = (await storedDiagram())!.graph.nodes.length;

  const exported = await exportedTurtle(page);
  expect(exported).not.toContain('{');
  const given = new Set(triples(exported));
  // Blank node labels are renamed by the export
  const named = new Parser()
    .parse(trig)
    .filter(
      ({ subject, object }) =>
        subject.termType !== 'BlankNode' && object.termType !== 'BlankNode'
    )
    .map(({ subject, predicate, object }) =>
      [subject.value, predicate.value, object.value].join(' ')
    );
  expect(named.filter((t) => !given.has(t))).toEqual([]);
  expect(exported).toContain('"Acme Holdings"@en');
  expect(exported).toContain('"register"');

  // One step of undo
  await page.keyboard.press('Control+z');
  await expect.poll(nodeCount(storedDiagram)).toBe(0);

  await paste(page, trig);
  await expect(dialog(page)).toContainText('Added:');
  await done(page);
  await expect.poll(nodeCount(storedDiagram)).toBe(count);
});
