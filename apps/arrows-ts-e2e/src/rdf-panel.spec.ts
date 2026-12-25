import type { Locator, Page } from '@playwright/test';
import { Parser } from 'n3';
import {
  clickCanvas,
  dialog,
  expect,
  localEntry,
  menuItem,
  openMenu,
  savedStatus,
  test,
  twoNodes,
} from './fixtures';

// A new RDF diagram and what is written on its nodes (FR-033 to FR-038). All
// names are invented.

const newRdfDiagram = async (page: Page) => {
  await openMenu(page);
  await menuItem(page, 'New…').click();
  await dialog(page).getByLabel('RDF – ontology and assets').check();
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(dialog(page)).toHaveCount(0);
};

test('a new RDF diagram has an individual that an import replaces, and undo brings back', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const nodes = async () => (await storedDiagram())?.graph.nodes;
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  await newRdfDiagram(page);
  await expect
    .poll(nodes)
    .toMatchObject([{ caption: '', layer: 'assets', properties: {} }]);
  await expect(
    page.getByRole('radio', { name: 'Make Assets active' })
  ).toBeChecked();
  const first = await nodes();

  // An import takes its place, and one undo brings it back
  await openMenu(page);
  await menuItem(page, 'Import').click();
  await dialog(page)
    .locator('textarea')
    .fill(
      `@prefix : <http://zoo.example/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
:Dog a owl:Class . :rex a :Dog .`
    );
  await dialog(page).getByRole('button', { name: 'Import' }).click();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect
    .poll(nodes)
    .toMatchObject([{ iri: 'Dog' }, { iri: 'rex', layer: 'assets' }]);
  await page.keyboard.press('Control+z');
  await expect.poll(nodes).toEqual(first);
});

test('the first character typed on a selected node is kept in RDF, not in LPG', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const nodes = async () => (await storedDiagram())?.graph.nodes;
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  // In an LPG diagram the first character only opens the text, as before
  await clickCanvas(page, -150, 0);
  await page.keyboard.type('person');
  await expect.poll(async () => (await nodes())?.[0].caption).toBe('erson');
  await page.keyboard.press('Escape');

  // The selected individual takes every character (FR-033(i)), with a real Shift
  await newRdfDiagram(page);
  await expect.poll(async () => (await nodes())?.length).toBe(1);
  await page.keyboard.press('Shift+P');
  await page.keyboard.type('erson');
  await expect.poll(async () => (await nodes())?.[0].caption).toBe('Person');
  await page.keyboard.press('Escape');

  // Any letter counts. Playwright has no key for Å, so Chromium gets it directly
  const session = await page.context().newCDPSession(page);
  const key = { key: 'Å', windowsVirtualKeyCode: 221 };
  await session.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    text: 'Å',
    ...key,
  });
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await page.keyboard.type('sa');
  await expect.poll(async () => (await nodes())?.[0].caption).toBe('Åsa');
  await page.keyboard.press('Escape');

  // A character replaces the text, and undo brings it back
  await page.keyboard.press('x');
  await expect.poll(async () => (await nodes())?.[0].caption).toBe('x');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await nodes())?.[0].caption).toBe('Åsa');

  const before = await nodes();
  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  expect(await nodes()).toEqual(before);
});

const panel = (page: Page) => page.locator('aside');
const field = (page: Page, name: string) =>
  panel(page).getByRole('textbox', { name, exact: true });
const combobox = (page: Page, name: string) =>
  panel(page).getByRole('combobox', { name, exact: true });
const option = (page: Page, name: string | RegExp) =>
  page.getByRole('option', { name, exact: true });
const button = (page: Page, name: string) =>
  panel(page).getByRole('button', { name, exact: true });
// The property of the last, empty row of the `rdfs` rows
const addRdfs = async (page: Page, choice: string) => {
  await panel(page)
    .getByRole('listbox', { name: 'Add rdfs', exact: true })
    .click();
  await option(page, choice).click();
};
const exportedTurtle = async (page: Page) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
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

// The text that is drawn, as the SVG export has it
const drawnSvg = async (page: Page) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
  await dialog(page)
    .locator('.menu .item')
    .getByText('SVG', { exact: true })
    .click();
  const href = await dialog(page)
    .getByRole('link', { name: 'Download' })
    .getAttribute('href');
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);
  const [type, data] = (href ?? '').split(',');
  return type.endsWith('base64')
    ? Buffer.from(data, 'base64').toString()
    : decodeURIComponent(data);
};

const node = (
  id: string,
  caption: string,
  layer: string,
  x: number,
  properties: Record<string, string> = {}
) => ({
  id,
  position: { x, y: 0 },
  caption,
  labels: [],
  properties,
  style: {},
  layer,
});
const rdfDiagram = (nodes: ReturnType<typeof node>[]) => ({
  diagramName: 'Seeded',
  graph: {
    notation: 'RDF',
    rdf: {
      baseIri: 'http://example.org/',
      prefixes: [],
      objectProperties: [],
      nodeLabels: true,
    },
    nodes,
    relationships: [],
    style: {},
  },
});

test('label, IRI and a typed value on an individual without a type are saved and exported', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const first = async () => (await storedDiagram())?.graph.nodes[0];
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await newRdfDiagram(page);

  // Written on the canvas, then changed in the panel
  await page.keyboard.press('Shift+R');
  await page.keyboard.type('ex');
  await page.keyboard.press('Escape');
  await expect(field(page, 'IRI')).toHaveValue(':Rex');
  await field(page, 'IRI').fill('dog1');
  await field(page, 'IRI').press('Enter');
  await field(page, 'Label 1').fill('Rex the dog');

  await button(page, 'Add Datatype property').click();
  await expect(panel(page)).toContainText(
    'No properties yet. Type a name to add one.'
  );
  await combobox(page, 'Property').fill('weight');
  await option(page, 'New property “weight”').click();
  await expect(field(page, 'Value of weight')).toBeFocused();
  await field(page, 'Value of weight').fill('12');
  await field(page, 'Value of weight').press('Enter');
  await button(page, 'Type of weight').click();
  await combobox(page, 'Type of weight').fill('decimal');
  await option(page, 'xsd:decimal').click();
  await expect(button(page, 'Type of weight')).toBeFocused();
  await expect
    .poll(first)
    .toMatchObject({ properties: { weight: '"12"^^xsd:decimal' } });
  await expect(field(page, 'Value of weight')).toHaveValue('12');

  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  const turtle = await exportedTurtle(page);
  expect(turtle).toContain('dog1');
  expect(turtle).toContain('"Rex the dog"');
  expect(turtle).toContain('"12"^^xsd:decimal');
});

test('a class gets labels, comments, links, a superclass and a datatype property, and keeps every value', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const graph = async () => (await storedDiagram())?.graph;
  const first = async () => (await graph())?.nodes[0];
  const properties = async () => (await first())?.properties;
  const classes = rdfDiagram([
    node('n0', 'Person', 'ontology', -200),
    node('n1', 'Agent', 'ontology', 200, { since: 'xsd:date' }),
  ]);
  const since = {
    name: 'since',
    functional: false,
    transitive: false,
    symmetric: false,
    subPropertyOf: 'started',
    inverseOf: '',
  };
  await seed([localEntry('seeded', 'Seeded')], {
    seeded: {
      ...classes,
      graph: {
        ...classes.graph,
        rdf: { ...classes.graph.rdf, objectProperties: [since] },
      },
    },
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await page.keyboard.press('Control+a');
  await expect(panel(page)).toContainText('classes:2');
  await clickCanvas(page, 0, 250);
  await clickCanvas(page, -200, 0);
  await expect(field(page, 'Label 1')).toHaveValue('Person');

  // The rows of a class, in their order, with their explanations (UX-I12, I13)
  await expect(panel(page)).toContainText(
    new RegExp(
      [
        'Class',
        'IRI',
        'follows the label until set manually',
        'rdfs:label',
        'the readable name; the first one is shown on the canvas',
        'Add Label',
        'rdfs:comment',
        'a description',
        'Add Comment',
        'Datatype properties',
        'values that individuals of this class can have',
        'Add Datatype property',
        'Style',
      ].join('[\\s\\S]*')
    )
  );
  await expect(panel(page)).not.toContainText('Selection:');

  // A second label with a language; without the first one it moves up
  await button(page, 'Add Label').click();
  await expect(field(page, 'Label 2')).toBeFocused();
  await field(page, 'Label 2').fill('Människa');
  await field(page, 'Language of label 2').fill('sv');
  await field(page, 'Language of label 2').press('Enter');
  await expect.poll(properties).toEqual({ 'rdfs:label': '"Människa"@sv' });
  expect(await drawnSvg(page)).not.toContain('Människa');
  await button(page, 'Remove label 1').click();
  await expect(field(page, 'Label 1')).toHaveValue('Människa');
  await expect(field(page, 'Label 1')).toBeFocused();
  await expect(field(page, 'IRI')).toHaveValue(':Människa');
  await expect
    .poll(first)
    .toMatchObject({ caption: 'Människa', language: 'sv', properties: {} });
  const svg = await drawnSvg(page);
  expect(svg).toContain('Människa');
  expect(svg).not.toContain('Person');

  await field(page, 'Comment 1').fill('first');
  await field(page, 'Language of comment 1').fill('en');
  await field(page, 'Language of comment 1').press('Enter');
  await button(page, 'Add Comment').click();
  const comment = field(page, 'Comment 2');
  await expect(comment).toBeFocused();

  // A long text leaves the height of the text area, and Escape restores it
  const height = async () => (await comment.boundingBox())?.height;
  const atRest = await height();
  await comment.fill('a long line of text\n'.repeat(12));
  expect(await height()).toBe(atRest);
  expect(
    await comment.evaluate((el) => el.scrollHeight > el.clientHeight)
  ).toBe(true);
  await comment.press('Escape');
  await expect(comment).toHaveValue('');

  // Enter is a new line, stored when the field loses the focus
  await comment.fill('second');
  await comment.press('Enter');
  await comment.pressSequentially('line');
  await expect(comment).toHaveValue('second\nline');
  await comment.press('Shift+Enter');
  await expect(comment).toHaveValue('second\nline\n');
  await comment.press('Backspace');
  expect((await properties())?.['rdfs:comment ']).toBeUndefined();
  await comment.blur();
  expect(await height()).toBe(atRest);

  // Three lines, no title or resize handle, and the row is aligned with its top
  await expect(comment).toHaveCSS('height', '66px');
  await expect(comment).toHaveCSS('resize', 'none');
  expect(await comment.getAttribute('title')).toBeNull();
  const top = async (part: Locator) => (await part.boundingBox())?.y;
  expect(await top(field(page, 'Language of comment 2'))).toBe(
    await top(comment)
  );
  expect(await top(button(page, 'Remove comment 2'))).toBe(await top(comment));

  // A tag that is not a language tag is not saved
  await field(page, 'Language of comment 2').fill('not a tag');
  await field(page, 'Language of comment 2').press('Enter');
  await expect(panel(page)).toContainText(
    'Use a language tag, such as en or sv-SE.'
  );
  await expect
    .poll(async () => (await properties())?.['rdfs:comment '])
    .toBe('second\nline');
  await field(page, 'Language of comment 2').press('Escape');

  // A new empty row follows as soon as the row has a value
  await addRdfs(page, 'seeAlso');
  await expect(field(page, 'seeAlso')).toBeFocused();
  await field(page, 'seeAlso').fill('https://example.org/people');
  await expect(
    panel(page).getByRole('listbox', { name: 'Add rdfs', exact: true })
  ).toBeVisible();
  await field(page, 'seeAlso').press('Enter');
  const comments = {
    'rdfs:comment': '"first"@en',
    'rdfs:comment ': 'second\nline',
    'rdfs:seeAlso': 'https://example.org/people',
  };
  await expect.poll(properties).toEqual(comments);

  await addRdfs(page, 'subClassOf');
  await option(page, /^Agent/).click();
  await expect
    .poll(async () => (await graph())?.relationships.map(({ type }) => type))
    .toEqual(['rdfs:subClassOf']);
  await expect(panel(page).getByText('Agent (:Agent)')).toBeVisible();
  await expect(button(page, 'Remove subClassOf Agent (:Agent)')).toBeVisible();

  await button(page, 'Add Datatype property').click();
  await field(page, 'Name, property 1').fill('age');
  // From the edited field straight to the search
  await combobox(page, 'Range, property 1').click();
  await combobox(page, 'Range, property 1').fill('integer');
  await option(page, 'xsd:integer').click();
  await expect.poll(properties).toEqual({ ...comments, age: 'xsd:integer' });

  // Removing one comment leaves the other, and undo brings it back
  await button(page, 'Remove comment 1').click();
  await expect
    .poll(async () => Object.keys((await properties()) ?? {}))
    .toEqual(['rdfs:comment ', 'rdfs:seeAlso', 'age']);
  await page.locator('button:has(.undo.icon)').first().click();
  await expect
    .poll(async () => Object.keys((await properties()) ?? {}))
    .toHaveLength(4);

  // A property with a "subproperty of" is edited where the panel does not show it
  await clickCanvas(page, 0, 250);
  await clickCanvas(page, 200, 0);
  await expect(field(page, 'Name, property 1')).toHaveValue('since');
  await expect(panel(page)).not.toContainText(/subproperty of/i);
  await combobox(page, 'Range, property 1').click();
  await combobox(page, 'Range, property 1').fill('gYear');
  await option(page, 'xsd:gYear').click();
  await expect
    .poll(async () => (await graph())?.nodes[1].properties)
    .toEqual({ since: 'xsd:gYear' });

  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  const turtle = await exportedTurtle(page);
  expect(turtle).toContain('"Människa"@sv');
  expect(turtle).toContain('"first"@en');
  expect(turtle).toMatch(/second(\\n|\n)line/);
  expect(turtle).toContain('<https://example.org/people>');
  expect(turtle).toMatch(/rdfs:subPropertyOf\s+:started/);
  expect(turtle).not.toContain('"Person"');
  await clickCanvas(page, -200, 0);
  await expect(field(page, 'Label 1')).toHaveValue('Människa');
  await expect(field(page, 'Language of label 1')).toHaveValue('sv');
  await expect(field(page, 'Comment 1')).toHaveValue('first');
  await expect(field(page, 'Language of comment 1')).toHaveValue('en');

  // View mode disables adding and removing `subClassOf`, not the text fields
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByRole('toolbar', { name: 'View mode' })).toBeVisible();
  await expect(button(page, 'Remove subClassOf Agent (:Agent)')).toBeDisabled();
  await expect(button(page, 'Add Label')).toBeEnabled();
  await expect(field(page, 'Label 1')).toBeEditable();
});

test('a rename on the canvas never drops another value, and the caret stays', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const properties = async () =>
    (await storedDiagram())?.graph.nodes[0].properties;
  await seed([localEntry('seeded', 'Seeded')], {
    seeded: rdfDiagram([
      node('n0', 'Person', 'ontology', 0, {
        name: 'a',
        other: 'b',
        'rdfs:comment': 'c',
        'rdfs:comment ': 'd',
      }),
    ]),
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Enter');
  const keys = page.locator('input[style*="text-align: right"]');
  await expect(keys).toHaveCount(4);

  await keys.nth(1).selectText();
  await page.keyboard.type('names');
  await expect.poll(properties).toEqual({
    name: 'a',
    'names ': 'b',
    'rdfs:comment': 'c',
    'rdfs:comment ': 'd',
  });

  await keys.nth(3).focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(keys.nth(3)).toHaveValue('rdfs:comment ');
  expect(Object.values((await properties()) ?? {})).toEqual([
    'a',
    'b',
    'c',
    'd',
  ]);
});

test('label, IRI and language written in the panel land on their node, are undone and survive a reload', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const nodes = async () => (await storedDiagram())?.graph.nodes;
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const seeded = twoNodes();
  await seed([localEntry('seeded', 'Seeded')], {
    seeded: {
      ...seeded,
      graph: {
        ...seeded.graph,
        ...{
          notation: 'RDF',
          rdf: {
            baseIri: 'http://example.org/',
            prefixes: [],
            objectProperties: [],
            nodeLabels: true,
          },
        },
        nodes: seeded.graph.nodes.map((node, i) => ({
          ...node,
          layer: 'ontology',
          properties: i === 0 ? { name: 'xsd:string' } : {},
        })),
      },
    },
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  // The drawn property widens the picture to the left, so both nodes are drawn
  // right of their positions
  const [first, second] = [-84, 216];

  // A fixed IRI stays when the label changes. Keys in a field are not shortcuts.
  await clickCanvas(page, first, 0);
  await field('Label 1').pressSequentially('Persons');
  await field('Label 1').press('Backspace');
  // An unknown prefix is refused, and nothing is stored
  await field('IRI').fill('foo:X');
  await field('IRI').press('Enter');
  await expect(panel(page)).toContainText('The prefix “foo” is not known.');
  await expect(field('IRI')).toHaveValue('foo:X');
  await expect(field('IRI')).toHaveAttribute('aria-invalid', 'true');
  await expect(savedStatus(page)).toBeVisible();
  expect((await nodes())?.[0]).not.toHaveProperty('iri');
  await field('IRI').fill('Human');
  await field('IRI').press('Enter');
  await field('Label 1').fill('People');
  await field('Language of label 1').fill('sv');
  await clickCanvas(page, second, 0);
  await expect
    .poll(nodes)
    .toMatchObject([
      { caption: 'People', iri: 'Human', language: 'sv' },
      { caption: '' },
    ]);
  expect((await nodes())?.[1]).not.toHaveProperty('language');
  await expect(field('Label 1')).toHaveValue('');

  // The property of the node is still there. An emptied IRI follows the label.
  await clickCanvas(page, first, 0);
  await expect(page.locator('input[value="xsd:string"]')).toBeVisible();
  await expect(field('IRI')).toHaveValue(':Human');
  await field('IRI').fill('');
  await field('IRI').press('Enter');
  await expect(field('IRI')).toHaveValue(':People');
  await expect.poll(async () => (await nodes())?.[0]).not.toHaveProperty('iri');
  await page.locator('button:has(.undo.icon)').first().click();
  await expect.poll(async () => (await nodes())?.[0]).toHaveProperty('iri');

  const before = await nodes();
  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  expect(await nodes()).toEqual(before);
  await clickCanvas(page, first, 0);
  await expect(field('IRI')).toHaveValue(':Human');
  await expect(field('Label 1')).toHaveValue('People');
  await expect(field('Language of label 1')).toHaveValue('sv');

  // One label for several nodes
  await page.keyboard.down('Control');
  await clickCanvas(page, second, 0);
  await page.keyboard.up('Control');
  await field('rdfs:label').fill('Group');
  await expect
    .poll(nodes)
    .toMatchObject([
      { caption: 'Group', iri: 'Human', properties: { name: 'xsd:string' } },
      { caption: 'Group' },
    ]);
});

test('a value typed on an individual of a class takes the range of the class', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const graph = async () => (await storedDiagram())?.graph;
  const seeded = rdfDiagram([
    node('n0', 'Person', 'ontology', -200),
    node('n1', 'Agent', 'ontology', 200),
    { ...node('n2', 'Anna', 'assets', 0), position: { x: 0, y: 200 } },
  ]);
  await seed([localEntry('seeded', 'Seeded')], {
    seeded: {
      ...seeded,
      graph: {
        ...seeded.graph,
        relationships: [
          {
            id: 'r0',
            fromId: 'n0',
            toId: 'n1',
            type: 'rdfs:subClassOf',
            properties: {},
            style: {},
          },
        ],
      },
    },
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  // An arrow that is already on the canvas is a row in "rdfs"
  await clickCanvas(page, -200, -100);
  await expect(button(page, 'Remove subClassOf Agent (:Agent)')).toBeVisible();
  await button(page, 'Add Datatype property').click();
  await field(page, 'Name, property 1').fill('age');
  await combobox(page, 'Range, property 1').click();
  await combobox(page, 'Range, property 1').fill('integer');
  await option(page, 'xsd:integer').click();
  await expect
    .poll(async () => (await graph())?.nodes[0].properties)
    .toEqual({ age: 'xsd:integer' });

  // One click from the edited IRI field to "Add type"
  await clickCanvas(page, 0, 100);
  await field(page, 'IRI').fill('anna1');
  await combobox(page, 'Add type').click();
  await page.getByRole('option', { name: 'Person' }).click();
  await expect(button(page, 'Remove type Person (:Person)')).toBeVisible();

  await button(page, 'Add Datatype property').click();
  await combobox(page, 'Property').fill('age');
  await option(page, 'age').click();
  await field(page, 'Value of age').fill('34');
  await field(page, 'Value of age').press('Enter');
  await expect
    .poll(async () => (await graph())?.nodes[2])
    .toMatchObject({ iri: 'anna1', properties: { age: '34' } });

  // The rows of an individual, in their order, with their explanations
  await expect(panel(page)).toContainText(
    new RegExp(
      [
        'Individual',
        'IRI',
        'rdfs:label',
        'Add Label',
        'Types',
        'the classes this individual belongs to',
        'rdfs:comment',
        'Add Comment',
        'Datatype properties',
        "this individual's own values",
        'Add Datatype property',
        'Style',
      ].join('[\\s\\S]*')
    )
  );
  await expect(button(page, 'Duplicate')).toBeVisible();
  await expect(button(page, 'Delete')).toBeVisible();

  // View mode disables adding and removing a type, not the values
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByRole('toolbar', { name: 'View mode' })).toBeVisible();
  await expect(button(page, 'Remove type Person (:Person)')).toBeDisabled();
  await expect(combobox(page, 'Add type')).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  await expect(field(page, 'Value of age')).toBeEditable();
  await page.getByRole('button', { name: 'Keep layout and edit' }).click();

  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  const triples = new Parser().parse(await exportedTurtle(page));
  const value = triples.find(
    ({ subject, predicate }) =>
      subject.value === 'http://example.org/anna1' &&
      predicate.value === 'http://example.org/age'
  )?.object;
  expect(value?.value).toBe('34');
  expect(value && 'datatype' in value && value.datatype.value).toBe(
    'http://www.w3.org/2001/XMLSchema#integer'
  );
});
