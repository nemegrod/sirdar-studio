import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { Parser } from 'n3';
import {
  dialog,
  expect,
  localEntry,
  menuItem,
  openMenu,
  readStoredDiagram,
  savedStatus,
  test,
  type StoredDiagram,
} from './fixtures';

const base = 'https://example.com/zoo#';
const foaf = 'http://xmlns.com/foaf/0.1/';
const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const rdfs = 'http://www.w3.org/2000/01/rdf-schema#';
const owl = 'http://www.w3.org/2002/07/owl#';
const xsd = 'http://www.w3.org/2001/XMLSchema#';

// Two classes above two individuals, one of them with a non-Latin class, and one
// arrow without a predicate. It is from an earlier version, where a label was a
// property.
const zoo = () => {
  const node = (
    id: string,
    caption: string,
    layer: string,
    x: number,
    y: number,
    properties: Record<string, string> = {}
  ) => ({
    id,
    position: { x, y },
    caption,
    labels: [],
    properties,
    style: {},
    layer,
  });
  const arrow = (id: string, fromId: string, toId: string, type: string) => ({
    id,
    fromId,
    toId,
    type,
    properties: {},
    style: {},
  });
  return {
    diagramName: 'Zoo',
    graph: {
      notation: 'RDF',
      rdf: {
        baseIri: 'http://example.org/',
        prefixes: [],
        objectProperties: [{ name: 'likes', symmetric: true }],
      },
      nodes: [
        node('n0', 'Keeper', 'ontology', -250, -150, {
          'foaf:name': 'xsd:string',
        }),
        node('n1', 'Собака', 'ontology', 150, -150),
        node('n2', 'anna', 'assets', -150, 100, {
          'foaf:name': 'Anna',
          'rdfs:label': '"Annie"@sv',
        }),
        node('n3', 'rex', 'assets', 150, 100),
      ],
      relationships: [
        arrow('r0', 'n1', 'n0', 'rdfs:subClassOf'),
        arrow('r1', 'n2', 'n0', 'rdf:type'),
        arrow('r2', 'n3', 'n1', 'rdf:type'),
        arrow('r3', 'n2', 'n3', 'knows'),
        arrow('r4', 'n3', 'n2', ''),
        arrow('r5', 'n0', 'n1', 'likes'),
      ],
      style: { 'font-family': 'Nunito' },
    },
  } as unknown as StoredDiagram;
};

const triples = (text: string) =>
  new Parser()
    .parse(text)
    .map(({ subject, predicate, object }) =>
      [subject.value, predicate.value, object.value].join(' ')
    )
    .sort();

const assetsTriples = [
  `${base}anna ${rdf}type ${owl}NamedIndividual`,
  `${base}anna ${rdf}type ${base}Keeper`,
  `${base}anna ${foaf}name Anna`,
  `${base}anna ${rdfs}label Annie`,
  `${base}anna ${base}knows ${base}rex`,
  `${base}rex ${rdf}type ${owl}NamedIndividual`,
  `${base}rex ${rdf}type ${base}Собака`,
];
const ontologyTriples = [
  `${base}Keeper ${rdf}type ${owl}Class`,
  `${base}Собака ${rdf}type ${owl}Class`,
  `${base}Собака ${rdfs}subClassOf ${base}Keeper`,
  `${base}likes ${rdf}type ${owl}ObjectProperty`,
  `${base}likes ${rdf}type ${owl}SymmetricProperty`,
  `${base}likes ${rdfs}domain ${base}Keeper`,
  `${base}likes ${rdfs}range ${base}Собака`,
  `${foaf}name ${rdf}type ${owl}DatatypeProperty`,
  `${foaf}name ${rdfs}domain ${base}Keeper`,
  `${foaf}name ${rdfs}range ${xsd}string`,
];

const openExport = async (page: Page, tab: string) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
  await openTab(page, tab);
};
const openTab = (page: Page, name: string) =>
  dialog(page).locator('.menu .item').getByText(name, { exact: true }).click();
const close = async (page: Page) => {
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);
};
const turtle = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Turtle' });
const svgText = async (page: Page) => {
  const link = dialog(page).getByRole('link', { name: 'Download' });
  await expect(link).toHaveAttribute('download', 'Zoo.svg');
  const href = (await link.getAttribute('href')) as string;
  return Buffer.from(href.split(',')[1], 'base64').toString('utf8');
};
/** The words the picture shows, leaving out the embedded font. */
const svgWords = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
    .map((match) => match[1])
    .join(' ');
const createDiagram = async (page: Page, choice: string) => {
  await openMenu(page);
  await menuItem(page, 'New…').click();
  await dialog(page).getByLabel(choice).check();
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(dialog(page)).toHaveCount(0);
};
const importText = async (page: Page, text: string) => {
  await openMenu(page);
  await menuItem(page, 'Import').click();
  await dialog(page).locator('textarea').fill(text);
  await dialog(page).getByRole('button', { name: 'Import' }).click();
};

test('an RDF diagram is exported by its shown layers, and whole as JSON and URL', async ({
  page,
  context,
  seed,
  storedDiagram,
}) => {
  await seed([localEntry('seeded', 'Zoo')], { seeded: zoo() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  // Base IRI and prefix, set in the panel
  const panel = page.locator('aside');
  await panel.getByRole('textbox', { name: 'Base IRI' }).fill(base);
  await panel.getByRole('textbox', { name: 'Base IRI' }).press('Enter');
  await panel
    .getByRole('textbox', { name: 'Prefix', exact: true })
    .fill('foaf');
  await panel
    .getByRole('textbox', { name: 'Namespace', exact: true })
    .fill(foaf);
  await panel.getByRole('button', { name: 'Add prefix' }).click();
  await expect
    .poll(async () => (await storedDiagram())?.graph)
    .toMatchObject({
      rdf: { baseIri: base, prefixes: [{ prefix: 'foaf', namespace: foaf }] },
    });
  const stored = (await storedDiagram())?.graph;
  expect(stored?.nodes[2]).toMatchObject({
    caption: 'Annie',
    language: 'sv',
    iri: 'anna',
  });

  // Both layers: the formats, the Turtle text, one warning and the download
  await openExport(page, 'Turtle');
  await expect(dialog(page).locator('.menu .item')).toHaveText([
    'PNG',
    'SVG',
    'Turtle',
    'JSON',
    'URL',
  ]);
  await expect(dialog(page)).toContainText('Includes: Ontology and Assets.');
  await expect(dialog(page).getByText('1 warning')).toBeVisible();
  const text = await turtle(page).inputValue();
  expect(text).toContain(`@base <${base}>`);
  expect(text).toContain(`@prefix foaf: <${foaf}>`);
  const all = triples(text);
  expect(all).toEqual([...assetsTriples, ...ontologyTriples].sort());
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog(page).getByRole('link', { name: 'Download' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Zoo.ttl');
  expect(readFileSync(await download.path(), 'utf8')).toBe(text);
  await openTab(page, 'SVG');
  expect(svgWords(await svgText(page))).toContain('subClassOf');
  await close(page);

  // Ontology hidden: only Assets in Turtle and pictures, with type labels
  await page.getByRole('checkbox', { name: 'Show Ontology' }).uncheck();
  await openExport(page, 'Turtle');
  await expect(dialog(page)).toContainText(
    'Includes: Assets only. Ontology is hidden.'
  );
  await expect(dialog(page).getByText('1 warning')).toBeVisible();
  expect(triples(await turtle(page).inputValue())).toEqual(
    [...assetsTriples].sort()
  );
  await openTab(page, 'SVG');
  const assetsSvg = await svgText(page);
  const words = svgWords(assetsSvg);
  for (const shown of ['Annie', 'rex', 'knows', 'Keeper', 'Собака']) {
    expect(words).toContain(shown);
  }
  expect(words).not.toContain('subClassOf');
  expect(words).not.toContain('xsd:string');
  // The embedded font covers the Cyrillic type label
  expect(assetsSvg).toMatch(/base64,[^}]*unicode-range: [^;}]*U\+400-45F/);
  await openTab(page, 'PNG');
  await expect(dialog(page).locator('img')).toHaveCount(3);

  // JSON and URL hold the whole diagram
  await openTab(page, 'JSON');
  await expect(dialog(page)).toContainText(
    'Contains the whole diagram, also hidden layers.'
  );
  const json = await dialog(page).locator('textarea').inputValue();
  expect(JSON.parse(json)).toEqual(stored);
  await openTab(page, 'URL');
  const url = (await dialog(page)
    .getByRole('link', { name: 'This Link' })
    .getAttribute('href')) as string;
  await close(page);

  const otherPage = await context.newPage();
  await otherPage.goto(url);
  await expect(otherPage).toHaveURL(/#\/local\/id=.+/);
  await expect(otherPage).toHaveTitle('Zoo - Sirdar Studio');
  expect((await readStoredDiagram(otherPage))?.graph).toEqual(stored);
  await otherPage.close();

  // Ontology only
  await page.getByRole('checkbox', { name: 'Show Ontology' }).check();
  await page.getByRole('checkbox', { name: 'Show Assets' }).uncheck();
  await openExport(page, 'SVG');
  await expect(dialog(page)).toContainText(
    'Includes: Ontology only. Assets is hidden.'
  );
  const ontologyWords = svgWords(await svgText(page));
  expect(ontologyWords).toContain('subClassOf');
  expect(ontologyWords).not.toContain('Annie');
  expect(ontologyWords).not.toContain('rex');
  await openTab(page, 'Turtle');
  const ontologyText = await turtle(page).inputValue();
  expect(ontologyText).not.toContain('NamedIndividual');
  expect(triples(ontologyText)).toContain(
    `${base}Собака ${rdfs}subClassOf ${base}Keeper`
  );
  await close(page);

  // The JSON into a new RDF diagram, and refused in an LPG diagram
  await createDiagram(page, 'RDF – ontology and assets');
  await importText(page, json);
  await expect(dialog(page)).toHaveCount(0);
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes.length)
    .toBe(4);
  const imported = (await storedDiagram())?.graph;
  expect(imported).toMatchObject({ notation: 'RDF' });
  expect(imported).toHaveProperty('rdf', (stored as { rdf?: unknown }).rdf);
  const content = (graph: typeof stored) => ({
    nodes: graph?.nodes.map(({ id, position, ...node }) => node),
    arrows: graph?.relationships.map(({ type }) => type),
  });
  expect(content(imported)).toEqual(content(stored));

  await createDiagram(page, 'LPG – labelled property graph');
  await importText(page, json);
  await expect(dialog(page).getByText('Unable to import')).toBeVisible();
});
