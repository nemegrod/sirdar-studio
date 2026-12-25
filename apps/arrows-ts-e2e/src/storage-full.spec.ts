import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import {
  clickCanvas,
  dialog,
  expect,
  localEntry,
  menuItem,
  openMenu,
  openRecentMenu,
  savedStatus,
  type StoredDiagram,
  test,
  twoNodes,
} from './fixtures';

const diagram = (name: string, notation: 'LPG' | 'RDF'): StoredDiagram => {
  const seeded = twoNodes(name);
  if (notation === 'LPG') return seeded;
  return {
    diagramName: name,
    graph: {
      ...seeded.graph,
      ...{
        notation: 'RDF',
        rdf: {
          baseIri: 'http://example.org/',
          prefixes: [],
          objectProperties: [],
        },
      },
      nodes: seeded.graph.nodes.map((node) => ({
        ...node,
        layer: 'ontology',
      })),
    },
  };
};

// Makes every write fail as in a full browser storage, until it is set to false
const setStorageFull = (page: Page, full: boolean) =>
  page.evaluate((full) => {
    const patched = window as unknown as { setItem?: Storage['setItem'] };
    patched.setItem ??= Storage.prototype.setItem;
    Storage.prototype.setItem = full
      ? () => {
          throw new DOMException('full', 'QuotaExceededError');
        }
      : patched.setItem;
  }, full);

const stored = (page: Page, fileId: string): Promise<StoredDiagram> =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
    'GRAPH|' + fileId
  );

// The text of a node: "Caption" in LPG, the first "rdfs:label" row in RDF
const textField = (notation: 'LPG' | 'RDF') => (page: Page) =>
  notation === 'LPG'
    ? page
        .locator('.field')
        .filter({ has: page.locator('> label:text-is("Caption")') })
        .locator('input')
    : page.getByRole('textbox', { name: 'Label 1', exact: true });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
// The messages only: the text of a dropdown also has the role "alert"
const message = (page: Page) =>
  page.getByRole('alert').and(page.locator('.message'));
const notSaved = (page: Page) => page.getByText('Not saved', { exact: true });
const question = (page: Page) =>
  dialog(page).filter({ hasText: 'Changes not saved' });
const toolbar = (page: Page) =>
  page.getByRole('toolbar', { name: 'View mode' });

const download = async (page: Page, click: () => Promise<void>) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()]);
  expect(file.suggestedFilename()).toBe('First.json');
  return JSON.parse(await readFile(await file.path(), 'utf8'));
};

const chooseRecent = async (page: Page, name: string) => {
  await openRecentMenu(page);
  await page.getByRole('option', { name, exact: true }).click();
  await page.mouse.move(600, 500);
};

for (const notation of ['LPG', 'RDF'] as const) {
  test(`${notation}: full storage shows the message and asks before another diagram`, async ({
    page,
    seed,
  }) => {
    const caption = textField(notation);
    await seed([localEntry('first', 'First'), localEntry('other', 'Other')], {
      first: diagram('First', notation),
      other: diagram('Other', notation),
    });
    await page.goto('/');
    await expect(savedStatus(page)).toBeVisible();
    // Loading a diagram saves it once more, with the default style filled in
    const before = await stored(page, 'first');
    await clickCanvas(page, -150, 0);

    await test.step('the message, "Not saved" and the download', async () => {
      await setStorageFull(page, true);
      await caption(page).fill('Camp');

      await expect(message(page)).toContainText(
        "The browser's storage is full, so your latest changes are not saved. You can export the diagram as JSON."
      );
      await expect(notSaved(page)).toBeVisible();
      await expect(caption(page)).toBeFocused();
      await expect(message(page).locator('.close')).toHaveCount(0);

      const file = await download(page, () =>
        message(page).getByRole('button', { name: 'Download JSON' }).click()
      );
      expect(file.nodes[0].caption).toBe('Camp');
      expect(await stored(page, 'first')).toEqual(before);
    });

    await test.step('view mode: the toolbar is below, the latest change downloads', async () => {
      await button(page, 'View').click();
      await expect(toolbar(page)).toBeVisible();
      const above = await message(page).boundingBox();
      const below = await toolbar(page).boundingBox();
      if (!above || !below) throw new Error('Not visible');
      expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);

      await caption(page).fill('Top');
      const file = await download(page, () =>
        message(page).getByRole('button', { name: 'Download JSON' }).click()
      );
      expect(file.nodes[0].caption).toBe('Top');
    });

    await test.step('every way asks, and nothing changes', async () => {
      const address = page.url();
      const unchanged = async () => {
        await expect(dialog(page)).toHaveCount(0);
        await expect(page).toHaveURL(address);
        await expect(caption(page)).toHaveValue('Top');
        await expect(toolbar(page)).toBeVisible();
        await expect(message(page)).toBeVisible();
      };

      await openMenu(page);
      await menuItem(page, 'New…').click();
      await dialog(page).getByRole('button', { name: 'Create' }).click();
      await expect(question(page)).toContainText(
        'They are lost if you open or create another diagram.'
      );
      await expect(button(page, 'Cancel')).toBeFocused();
      await expect(page).toHaveURL(address);
      await page.keyboard.press('Escape');
      await unchanged();

      await chooseRecent(page, 'Other');
      const file = await download(page, () =>
        question(page).getByRole('button', { name: 'Download JSON' }).click()
      );
      expect(file.nodes[0].caption).toBe('Top');
      await expect(question(page)).toBeVisible();
      await button(page, 'Cancel').click();
      await unchanged();

      await openRecentMenu(page);
      await page.getByRole('option', { name: 'Browse…', exact: true }).click();
      await dialog(page)
        .getByRole('cell', { name: 'Other', exact: true })
        .click();
      await dialog(page).getByRole('button', { name: 'Open' }).click();
      await expect(question(page)).toBeVisible();
      await button(page, 'Cancel').click();
      await unchanged();

      expect(await stored(page, 'first')).toEqual(before);
      expect(await stored(page, 'other')).toEqual(diagram('Other', notation));
    });

    await test.step('a save that works removes the message, and nothing asks', async () => {
      await setStorageFull(page, false);
      await caption(page).fill('Lodge');
      await expect(message(page)).toHaveCount(0);
      await expect(savedStatus(page)).toBeVisible();
      await expect(notSaved(page)).toHaveCount(0);
      expect((await stored(page, 'first')).graph.nodes[0].caption).toBe(
        'Lodge'
      );

      await chooseRecent(page, 'Other');
      await expect(page).toHaveURL(/id=other$/);
      await expect(dialog(page)).toHaveCount(0);
      await expect(savedStatus(page)).toBeVisible();
    });

    await test.step('"Continue without saving" opens the chosen diagram', async () => {
      await clickCanvas(page, -150, 0);
      await setStorageFull(page, true);
      await caption(page).fill('Ridge');
      await expect(message(page)).toBeVisible();
      await button(page, 'View').click();
      await expect(toolbar(page)).toBeVisible();

      await chooseRecent(page, 'First');
      await button(page, 'Continue without saving').click();
      await expect(page).toHaveURL(/id=first$/);
      await expect(dialog(page)).toHaveCount(0);
      await expect(toolbar(page)).toHaveCount(0);
      // Focus returns to the canvas: no control has it
      await expect(page.locator('body')).toBeFocused();
      await clickCanvas(page, -150, 0);
      await expect(caption(page)).toHaveValue('Lodge');
      expect((await stored(page, 'other')).graph.nodes[0].caption).toBe('');
    });
  });
}

const openMessage = (page: Page) =>
  message(page).filter({ hasText: 'could not be opened' });
const saveMessage = (page: Page) =>
  message(page).filter({ hasText: 'not saved' });

const expectBelow = async (upper: Locator, lower: Locator) => {
  const above = await upper.boundingBox();
  const below = await lower.boundingBox();
  if (!above || !below) throw new Error('Not visible');
  expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
};

// Makes every write fail whose content holds the text, as for a diagram that is
// too big for the room that is left. An empty text makes every write fail.
const noRoomFor = (text: string) => {
  const patched = window as unknown as { setItem?: Storage['setItem'] };
  const setItem = (patched.setItem ??= Storage.prototype.setItem);
  Storage.prototype.setItem = function (key: string, value: string) {
    if (value.includes(text)) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    setItem.call(this, key, value);
  };
};

const addressOf = (shared: StoredDiagram) =>
  '/#/import/json=' + Buffer.from(JSON.stringify(shared)).toString('base64');

for (const notation of ['LPG', 'RDF'] as const) {
  for (const emptyFits of [true, false]) {
    test(`${notation}: a shared address that does not fit, where a new diagram ${
      emptyFits ? 'does' : 'does not'
    }`, async ({ page, seed }) => {
      await seed([localEntry('first', 'First')], {
        first: diagram('First', notation),
      });
      await page.addInitScript(noRoomFor, emptyFits ? 'Shared' : '');
      await page.goto(addressOf(diagram('Shared', notation)));

      await expect(openMessage(page)).toContainText(
        "The diagram could not be opened, because it does not fit in the browser's storage."
      );
      // A new diagram, which is an RDF diagram with one individual
      await expect(page.getByText('Untitled graph')).toBeVisible();
      await expect(page.locator('body')).toBeFocused();
      expect(await stored(page, 'first')).toEqual(diagram('First', notation));
      const close = openMessage(page).getByRole('button', {
        name: 'Close message',
      });

      if (emptyFits) {
        await expect(savedStatus(page)).toBeVisible();
        await expect(message(page)).toHaveCount(1);
        await clickCanvas(page, 0, 0);
        await textField('RDF')(page).fill('Camp');
        await expect(savedStatus(page)).toBeVisible();
        await expect(openMessage(page)).toBeVisible();
        await close.click();
      } else {
        await expect(saveMessage(page)).toBeVisible();
        await expect(notSaved(page)).toBeVisible();
        await expectBelow(saveMessage(page), openMessage(page));
        await button(page, 'View').click();
        await expectBelow(openMessage(page), toolbar(page));
        await close.click();
        await expect(saveMessage(page)).toBeVisible();
      }
      await expect(openMessage(page)).toHaveCount(0);
    });
  }
}
