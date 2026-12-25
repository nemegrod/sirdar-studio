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

// Reading and removing hidden content, and the message when deletion removes it
// (story 26). All names are invented.

const EX = 'http://example.org/';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const restriction = `@prefix : <${EX}> .
@prefix owl: <${OWL}> .
@prefix rdfs: <${RDFS}> .
:Keeper rdfs:subClassOf [ a owl:Restriction ;
  owl:onProperty :feeds ; owl:someValuesFrom :Cage ] .
:Cage rdfs:comment "Iron"@en ; owl:deprecated "Järn"@sv .
`;
// Four statements about Keeper and its restriction, and one about Cage
const aboutKeeper = 4;
const all = aboutKeeper + 1;

type Hidden = Record<string, string>[][];
const comment = (node: string, text: string) => [
  { node },
  { name: 'rdfs:comment' },
  { text },
];

// Classes side by side around the centre of the canvas
const diagram = (
  captions: string[],
  hidden?: Hidden,
  notation: 'LPG' | 'RDF' = 'RDF'
): StoredDiagram => {
  const rdf = notation === 'RDF';
  return {
    diagramName: 'Seeded',
    graph: {
      ...(rdf
        ? {
            notation: 'RDF',
            rdf: {
              baseIri: EX,
              prefixes: [],
              objectProperties: [],
              ...(hidden && { hidden }),
            },
          }
        : {}),
      nodes: captions.map((caption, i) => ({
        id: 'n' + i,
        position: { x: (i - (captions.length - 1) / 2) * 300, y: 0 },
        caption,
        labels: [],
        properties: {},
        style: {},
        ...(rdf ? { layer: 'ontology' } : {}),
      })),
      relationships: [],
      style: {},
    },
  };
};
// Keeper has two statements and Cage one
const seededHidden = () => [
  comment('n0', 'one'),
  comment('n0', 'two'),
  comment('n1', 'three'),
];

type Seed = (
  entries: ReturnType<typeof localEntry>[],
  graphs: Record<string, StoredDiagram>
) => Promise<void>;
const open = async (page: Page, seed: Seed, seeded: StoredDiagram) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
};

const inspector = (page: Page) => page.locator('aside');
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const read = (page: Page) => button(page, 'Read hidden content');
const remove = (page: Page) => button(page, 'Remove hidden content');
const section = (page: Page) =>
  inspector(page).getByText('Hidden content', { exact: true });
const textArea = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Hidden content' });
const message = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'deleted' });
const selectKeeper = async (page: Page) => {
  await clickCanvas(page, -150, 0);
  await expect(inspector(page).locator('input').first()).toHaveValue('Keeper');
};

type Fixtures = { storedDiagram: () => Promise<StoredDiagram | null> };
const stored = (storedDiagram: Fixtures['storedDiagram']) => async () => {
  const graph = (await storedDiagram())?.graph as unknown as {
    nodes: unknown[];
    rdf: { hidden?: unknown[] };
  };
  return [graph.nodes.length, graph.rdf.hidden?.length ?? 0];
};

const parse = (text: string) => new Parser({ baseIRI: EX }).parse(text);
const predicates = (text: string) =>
  parse(text).map(({ predicate }) => predicate.value);
const exportedTurtle = async (page: Page) => {
  await button(page, 'Download / Export').click();
  await dialog(page)
    .locator('.menu .item')
    .getByText('Turtle', { exact: true })
    .click();
  const text = await dialog(page)
    .getByRole('textbox', { name: 'Turtle' })
    .inputValue();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);
  return text;
};

const readText = async (page: Page, title: string) => {
  await read(page).click();
  await expect(dialog(page).locator('.header')).toHaveText(title);
  await expect(textArea(page)).toBeFocused();
  await expect(textArea(page)).toHaveJSProperty('selectionStart', 0);
  await expect(textArea(page)).not.toBeEditable();
  const text = await textArea(page).inputValue();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(read(page)).toBeFocused();
  return text;
};

test('an imported restriction is counted, read, removed for a node and for all, and exported no longer', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, diagram(['Keeper', 'Cage']));
  await expect(section(page)).toHaveCount(0);
  await openMenu(page);
  await menuItem(page, 'Import').click();
  await dialog(page).locator('textarea').fill(restriction);
  await dialog(page)
    .getByRole('button', { name: 'Import', exact: true })
    .click();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);

  await expect(inspector(page)).toContainText(
    `${all} imported statements are not shown in the drawing. They are kept and exported.`
  );
  const whole = await readText(page, 'Hidden content');
  expect(whole).toContain('@prefix owl:');
  expect(parse(whole)).toHaveLength(all);

  await selectKeeper(page);
  await expect(inspector(page)).toContainText(
    `${aboutKeeper} imported statements about this class are not shown in the drawing. They are kept and exported.`
  );
  const ofKeeper = await readText(page, 'Hidden content of “Keeper”');
  expect(parse(ofKeeper)).toHaveLength(aboutKeeper);
  expect(predicates(ofKeeper)).toContain(OWL + 'someValuesFrom');

  await remove(page).click();
  await expect(section(page)).toHaveCount(0);
  await expect(page.locator('body')).toBeFocused();
  await expect.poll(stored(storedDiagram)).toEqual([2, 1]);
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  await expect.poll(stored(storedDiagram)).toEqual([2, 1]);
  const afterNode = predicates(await exportedTurtle(page));
  expect(afterNode).not.toContain(OWL + 'someValuesFrom');
  expect(afterNode).not.toContain(RDFS + 'subClassOf');

  // The whole diagram, with one undo step
  await expect(inspector(page)).toContainText(
    '1 imported statement is not shown'
  );
  await remove(page).click();
  await expect(section(page)).toHaveCount(0);
  await expect.poll(stored(storedDiagram)).toEqual([2, 0]);
  expect(await exportedTurtle(page)).not.toContain('Järn');
  await page.keyboard.press('Control+z');
  await expect.poll(stored(storedDiagram)).toEqual([2, 1]);
  await expect(inspector(page)).toContainText(
    '1 imported statement is not shown'
  );
  expect(await exportedTurtle(page)).toContain('Järn');
});

test('deleting a node or several: the message, a second Delete, and one undo', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, diagram(['Keeper', 'Cage'], seededHidden()));
  const two =
    '2 hidden statements about the deleted nodes were deleted too. Undo brings both back.';
  await selectKeeper(page);
  await page.keyboard.press('Delete');
  await expect(message(page)).toHaveText(two);
  await expect(button(page, 'Close message')).not.toBeFocused();
  await expect(page.locator('body')).toBeFocused();
  await expect.poll(stored(storedDiagram)).toEqual([1, 1]);

  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  await expect(message(page)).toHaveText(two);
  // One undo step, although Delete was pressed three times
  await page.keyboard.press('Control+z');
  await expect.poll(stored(storedDiagram)).toEqual([2, 3]);
  await expect(message(page)).toHaveCount(0);

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(message(page)).toContainText('3 hidden statements');
  await expect.poll(stored(storedDiagram)).toEqual([0, 0]);
  await page.keyboard.press('Control+z');
  await expect.poll(stored(storedDiagram)).toEqual([2, 3]);
  await expect(message(page)).toHaveCount(0);

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await button(page, 'Close message').click();
  await expect(message(page)).toHaveCount(0);
  await expect.poll(stored(storedDiagram)).toEqual([0, 0]);
});

test('a node whose IRI another node has keeps the content, without a message', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await open(page, seed, diagram(['Keeper', 'Keeper'], [comment('n0', 'one')]));
  await selectKeeper(page);
  await page.keyboard.press('Delete');
  await expect.poll(stored(storedDiagram)).toEqual([1, 1]);
  await expect(message(page)).toHaveCount(0);
});

test('the message is below the storage message', async ({ page, seed }) => {
  await open(page, seed, diagram(['Keeper', 'Cage'], seededHidden()));
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await selectKeeper(page);
  await page.keyboard.press('Delete');
  await expect(message(page)).toBeVisible();
  const storage = (await page.getByRole('alert').boundingBox())!;
  const deletion = (await message(page).boundingBox())!;
  expect(deletion.y).toBeGreaterThanOrEqual(storage.y + storage.height);
});

test('view mode: "Read" works, "Remove" is disabled, and the message stays below the toolbar', async ({
  page,
  seed,
}) => {
  await open(page, seed, diagram(['Keeper', 'Cage'], seededHidden()));
  const view = button(page, 'View');
  const toolbar = page.getByRole('toolbar', { name: 'View mode' });
  // "View" is disabled in view mode; the toolbar leads back
  const leave = button(page, 'Reset layout and edit');

  await view.click();
  await expect(toolbar).toBeVisible();
  await expect(remove(page)).toBeDisabled();
  await expect(
    inspector(page)
      .getByTitle('Available in edit mode')
      .filter({
        has: remove(page),
      })
  ).toHaveCount(1);
  expect(parse(await readText(page, 'Hidden content'))).toHaveLength(3);
  await leave.click();
  await expect(toolbar).toHaveCount(0);

  await selectKeeper(page);
  await view.click();
  await expect(remove(page)).toBeDisabled();
  expect(
    parse(await readText(page, 'Hidden content of “Keeper”'))
  ).toHaveLength(2);
  await leave.click();

  // A message from before the visit
  await selectKeeper(page);
  await page.keyboard.press('Delete');
  await view.click();
  await expect(message(page)).toBeVisible();
  const bar = (await toolbar.boundingBox())!;
  const deletion = (await message(page).boundingBox())!;
  expect(deletion.y).toBeGreaterThanOrEqual(bar.y + bar.height);
});

test('markup in a literal is shown as text and not run', async ({
  page,
  seed,
}) => {
  const markup =
    '</textarea><img src=x onerror="window.ran=1"><script>window.ran=2</script>';
  let alerts = 0;
  page.on('dialog', (alert) => {
    alerts++;
    void alert.dismiss();
  });
  await open(page, seed, diagram(['Keeper', 'Cage'], [comment('n0', markup)]));
  await read(page).click();
  const literal = parse(await textArea(page).inputValue())[0].object.value;
  expect(literal).toBe(markup);
  await expect(dialog(page).locator('img, script')).toHaveCount(0);
  expect(await page.evaluate(() => 'ran' in window)).toBe(false);
  expect(alerts).toBe(0);
});

test('no section without hidden content, in RDF and in LPG', async ({
  page,
  seed,
}) => {
  await open(page, seed, diagram(['Keeper', 'Cage']));
  await expect(inspector(page)).toContainText('Namespaces');
  await expect(section(page)).toHaveCount(0);
  await selectKeeper(page);
  await expect(section(page)).toHaveCount(0);

  await page.evaluate(
    (lpg) => localStorage.setItem('GRAPH|seeded', lpg),
    JSON.stringify(diagram(['Keeper', 'Cage'], undefined, 'LPG'))
  );
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  await expect(inspector(page)).not.toContainText('Namespaces');
  await expect(section(page)).toHaveCount(0);
  await selectKeeper(page);
  await expect(section(page)).toHaveCount(0);
});

test('the diagram count covers a hidden layer', async ({ page, seed }) => {
  await open(page, seed, diagram(['Keeper', 'Cage'], seededHidden()));
  await page.getByRole('checkbox', { name: 'Show Assets' }).uncheck();
  await expect(inspector(page)).toContainText(
    '3 imported statements are not shown'
  );
  await page.getByRole('checkbox', { name: 'Show Assets' }).check();
  await page.getByRole('radio', { name: 'Make Assets active' }).check();
  await page.getByRole('checkbox', { name: 'Show Ontology' }).uncheck();
  await expect(inspector(page)).toContainText(
    '3 imported statements are not shown'
  );
});
