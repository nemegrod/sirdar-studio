import { type Page } from '@playwright/test';
import {
  dialog,
  dragCanvas,
  expect,
  loadedFaces,
  localEntry,
  menuItem,
  openMenu,
  readStoredDiagram,
  savedStatus,
  test,
  twoNodes,
  type StoredDiagram,
} from './fixtures';

const labelledDiagram = (fontFamily: string): StoredDiagram => {
  const diagram = twoNodes('Trek');
  const [camp, pass] = diagram.graph.nodes;
  Object.assign(camp, { labels: ['Camp'], properties: { name: 'String' } });
  Object.assign(pass, { labels: ['Pass'], properties: { height: 'Int' } });
  diagram.graph.relationships = [
    {
      id: 'r0',
      fromId: 'n0',
      toId: 'n1',
      type: 'LEADS_TO',
      properties: {},
      style: {},
    },
  ];
  diagram.graph.style = { 'font-family': fontFamily };
  return diagram;
};

const openTab = async (page: Page, name: string) => {
  await dialog(page).locator('.menu .item').filter({ hasText: name }).click();
};

const dataUrlText = (dataUrl: string | null) =>
  Buffer.from((dataUrl ?? '').split(',')[1], 'base64').toString('utf8');

/** Opens the export dialog, checks all six formats and returns the exported URL. */
const checkAllExports = async (page: Page) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
  const download = dialog(page).getByRole('link', { name: 'Download' });
  const text = dialog(page).locator('textarea').first();

  await openTab(page, 'PNG');
  await expect(dialog(page).locator('img').first()).toBeVisible();
  await expect(download.first()).toHaveAttribute(
    'href',
    /^data:image\/png;base64,.{100}/
  );
  await expect(download.first()).toHaveAttribute('download', 'Trek.png');

  await openTab(page, 'SVG');
  await expect(dialog(page).locator('img')).toBeVisible();
  await expect(download).toHaveAttribute('download', 'Trek.svg');
  expect(dataUrlText(await download.getAttribute('href'))).toContain('<svg');

  await openTab(page, 'Cypher');
  await expect(text).toHaveValue(/CREATE[\s\S]*LEADS_TO/);

  await openTab(page, 'JSON');
  const stored = (await readStoredDiagram(page))?.graph;
  expect(JSON.parse(await text.inputValue())).toEqual(stored);

  await openTab(page, 'GraphQL');
  await expect(text).toHaveValue(/type Camp/);

  await openTab(page, 'URL');
  const url = await dialog(page)
    .getByRole('link', { name: 'This Link' })
    .getAttribute('href');
  expect(url).toMatch(/^http:\/\/localhost:4300\/#\/import\/json=/);
  return url as string;
};

test('exports all formats, and the URL opens the same diagram', async ({
  page,
  context,
  seed,
}) => {
  await seed([localEntry('seeded', 'Trek')], {
    seeded: labelledDiagram('sans-serif'),
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  const url = await checkAllExports(page);

  const otherPage = await context.newPage();
  await otherPage.goto(url);
  await expect(otherPage).toHaveURL(/#\/local\/id=.+/);
  await expect(otherPage).toHaveTitle('Trek - Sirdar Studio');
  expect(otherPage.url()).not.toContain('id=seeded');
  expect(await readStoredDiagram(otherPage)).toEqual(
    await readStoredDiagram(page)
  );
});

test('imports arrows JSON', async ({ page, seed, storedDiagram }) => {
  await seed([localEntry('seeded', 'Trek')], {
    seeded: labelledDiagram('sans-serif'),
  });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  await page.getByRole('button', { name: 'Download / Export' }).click();
  await openTab(page, 'JSON');
  const json = await dialog(page).locator('textarea').first().inputValue();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  await openMenu(page);
  await menuItem(page, 'Import').click();
  await dialog(page).locator('textarea').first().fill(json);
  await dialog(page).getByRole('button', { name: 'Import' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect
    .poll(async () => {
      const graph = (await storedDiagram())?.graph;
      return [graph?.nodes.length, graph?.relationships.length];
    })
    .toEqual([4, 2]);
});

for (const [family, format, bytes] of [
  // The subset "latin", and the whole original file
  ['Nunito', 'woff2', undefined],
  ['Bentham', 'ttf', 55468],
] as const) {
  test(`draws and exports with the app's own ${family}`, async ({
    page,
    seed,
  }) => {
    await seed([localEntry('seeded', 'Trek')], {
      seeded: labelledDiagram(family),
    });
    await page.goto('/');
    await expect(savedStatus(page)).toBeVisible();
    await expect.poll(() => loadedFaces(page, family)).toBe(1);

    await page.getByRole('button', { name: 'Download / Export' }).click();
    await openTab(page, 'PNG');
    await expect(dialog(page).locator('img').first()).toBeVisible();
    await openTab(page, 'SVG');
    await expect(dialog(page).locator('img')).toBeVisible();
    const svg = dataUrlText(
      await dialog(page)
        .getByRole('link', { name: 'Download' })
        .getAttribute('href')
    );
    // One file only, whose data is in the SVG
    expect(svg.match(/@font-face/g)).toHaveLength(1);
    expect(svg).toContain(family);
    expect(svg).not.toContain('/fonts/');
    const data = svg.match(/url\("data:font\/(\w+);base64,([^"]+)"\)/);
    expect(data?.[1]).toBe(format);
    if (bytes) {
      expect(Buffer.from(data?.[2] ?? '', 'base64')).toHaveLength(bytes);
    }
  });
}

test.describe('with the font files blocked', () => {
  test.use({ blockFonts: true });

  test('the app starts, saves and exports', async ({
    page,
    seed,
    storedDiagram,
  }) => {
    await seed([localEntry('seeded', 'Trek')], {
      seeded: labelledDiagram('Nunito'),
    });
    await page.goto('/');
    await expect(savedStatus(page)).toBeVisible();

    await dragCanvas(page, [-150, 0], [-150, -120]);
    await expect
      .poll(async () => (await storedDiagram())?.graph.nodes[0].position.y)
      .toBeLessThan(-100);
    await checkAllExports(page);
  });
});
