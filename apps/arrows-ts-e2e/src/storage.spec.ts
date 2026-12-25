import {
  dialog,
  driveEntry,
  expect,
  localEntry,
  menuItem,
  openMenu,
  openRecentMenu,
  savedStatus,
  test,
  twoNodes,
} from './fixtures';

const localHash = /#\/local\/id=.+/;

test('rename, Save As and reopen', async ({ page, seed, storedDiagram }) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  const diagramName = page.locator('.menu .item span[style*="bold"]');
  await expect(diagramName).toHaveText('Seeded');
  await expect(savedStatus(page)).toBeVisible();

  await diagramName.click();
  await dialog(page).locator('input').fill('Trek');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(async () => (await storedDiagram())?.diagramName)
    .toBe('Trek');
  await expect(page).toHaveTitle('Trek - Sirdar Studio');

  // The recent list takes over the new name when the diagram is opened.
  await page.reload();
  await expect(diagramName).toHaveText('Trek');
  await expect(savedStatus(page)).toBeVisible();

  await openMenu(page);
  await menuItem(page, 'Save As…').click();
  await dialog(page).locator('input').fill('Trek copy');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(diagramName).toHaveText('Trek copy');
  await expect(page).not.toHaveURL(/id=seeded$/);
  const original = twoNodes().graph;
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes)
    .toEqual(original.nodes);
  const copyUrl = page.url();

  // From the recent list
  await openRecentMenu(page);
  await page.getByRole('option', { name: 'Trek', exact: true }).click();
  await expect(page).toHaveURL(/id=seeded$/);
  await expect(diagramName).toHaveText('Trek');
  expect((await storedDiagram())?.graph.nodes).toEqual(original.nodes);

  await page.mouse.move(400, 500);
  await page.goto(copyUrl);
  await page.reload();
  await expect(diagramName).toHaveText('Trek copy');
  // BUG-006: the delayed save after loading closes the Browse dialog.
  // This wait goes away with the fix.
  await expect(savedStatus(page)).toBeVisible();

  // From the browse dialog
  await openRecentMenu(page);
  await page.getByRole('option', { name: 'Browse…', exact: true }).click();
  await dialog(page).getByRole('cell', { name: 'Trek', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/id=seeded$/);
  await expect(diagramName).toHaveText('Trek');
  expect((await storedDiagram())?.graph.nodes).toEqual(original.nodes);
});

test('New… stores a new diagram and keeps the old one', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  await openMenu(page);
  await expect(page.locator('.ui.simple.dropdown > .menu > .item')).toHaveText([
    'New…',
    /^Open/,
    'Save As…',
    'Import',
    'Help',
    'About',
  ]);
  await menuItem(page, 'New…').click();
  await expect(
    dialog(page).getByRole('radiogroup').locator('label')
  ).toHaveText(['LPG – labelled property graph', 'RDF – ontology and assets']);
  const rdf = dialog(page).getByRole('radio', {
    name: 'RDF – ontology and assets',
  });
  await expect(rdf).toBeChecked();
  await expect(rdf).toBeFocused();
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(localHash);
  await expect(page).not.toHaveURL(/id=seeded$/);
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes.length)
    .toBe(1);

  const keys = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith('GRAPH|'))
  );
  expect(keys).toHaveLength(2);
  const old = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('GRAPH|seeded') ?? 'null')
  );
  // Saving fills in the default graph style, so compare the drawn content.
  expect(old.diagramName).toBe('Seeded');
  expect(old.graph.nodes).toEqual(twoNodes().graph.nodes);
  expect(old.graph.relationships).toEqual([]);

  await openRecentMenu(page);
  await page.getByRole('option', { name: 'Seeded', exact: true }).click();
  await expect(page).toHaveURL(/id=seeded$/);
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes)
    .toEqual(twoNodes().graph.nodes);
});

test('skips a latest entry in Google Drive mode', async ({ page, seed }) => {
  await seed([driveEntry, localEntry('seeded', 'Seeded')], {
    seeded: twoNodes(),
  });
  await page.goto('/');
  await expect(page).toHaveURL(/#\/local\/id=seeded$/);
  await openRecentMenu(page);
  await expect(page.getByText('Recently accessed')).toBeVisible();
  await expect(page.getByText(driveEntry.diagramName)).toHaveCount(0);
  await expect(page.getByText('Google Drive')).toHaveCount(0);
});

test('opens a new diagram if there is only a Google Drive entry', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await seed([driveEntry], {});
  await page.goto('/');
  await expect(page).toHaveURL(localHash);
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes.length)
    .toBe(1);
});

test('treats a Google Drive address as no address', async ({ page, seed }) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/#/googledrive/ids=invented');
  await expect(page).toHaveURL(/#\/local\/id=seeded$/);
});

test('opens an unknown local id as an empty LPG diagram', async ({
  page,
  seed,
}) => {
  await seed([], {});
  await page.goto('/#/local/id=missing');
  await expect(savedStatus(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Node' })).toBeVisible();
});

test('takes no diagram from another page', async ({ page, seed }) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  const logged: string[] = [];
  page.on('console', (entry) => logged.push(entry.text()));
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  const content = () =>
    page.evaluate(() => [window.location.href, { ...localStorage }]);
  const before = await content();

  // As from a page at http://localhost:8000, made in the app itself
  await page.evaluate(
    (data) =>
      window.dispatchEvent(
        new MessageEvent('message', { data, origin: 'http://localhost:8000' })
      ),
    JSON.stringify(twoNodes('Sent'))
  );
  // Longer than the delay of a save
  await page.waitForTimeout(1000);
  await expect(page.getByText('Seeded', { exact: true })).toBeVisible();
  expect(await content()).toEqual(before);
  expect(logged.filter((text) => text.includes('Sent'))).toEqual([]);
});

test('takes over what an earlier version stored under its own keys', async ({
  page,
  storedDiagram,
}) => {
  const latest = { ...localEntry('latest', 'Latest'), timestamp: 2 };
  const older = { ...localEntry('older', 'Older'), timestamp: 1 };
  const olderGraph = JSON.stringify(twoNodes('Older'));
  await page.goto('/sirdar_logo.svg');
  await page.evaluate(
    (content) =>
      Object.entries(content).forEach(([key, text]) =>
        localStorage.setItem(key, text)
      ),
    {
      'neo4j-arrows-app.helpDismissed': 'true',
      'neo4j-arrows-app.favoriteExportFormat': '"svg"',
      'neo4j-arrows-app.recentlyAccessedDiagrams': JSON.stringify([
        latest,
        older,
      ]),
      'neo4j-arrows-app.rememberedConnectionParameters': '{}',
      'GRAPH|latest': JSON.stringify(twoNodes('Latest')),
      'GRAPH|older': olderGraph,
    }
  );

  await page.goto('/');
  await expect(page).toHaveURL(/id=latest$/);
  await expect(savedStatus(page)).toBeVisible();
  // The help does not open
  await expect(dialog(page)).toHaveCount(0);
  const content = await page.evaluate(() => ({ ...localStorage }));
  expect(Object.keys(content).sort()).toEqual([
    'GRAPH|latest',
    'GRAPH|older',
    'sirdar-studio.favoriteExportFormat',
    'sirdar-studio.helpDismissed',
    'sirdar-studio.recentlyAccessedDiagrams',
  ]);
  expect(content['GRAPH|older']).toBe(olderGraph);

  await page.getByRole('button', { name: 'Download / Export' }).click();
  await expect(dialog(page).locator('.menu .active.item')).toHaveText('SVG');
  await dialog(page).getByRole('button', { name: 'Done' }).click();

  await openRecentMenu(page);
  await page.getByRole('option', { name: 'Older', exact: true }).click();
  await expect(page).toHaveURL(/id=older$/);
  await expect
    .poll(async () => (await storedDiagram())?.graph.nodes)
    .toEqual(twoNodes().graph.nodes);
});
