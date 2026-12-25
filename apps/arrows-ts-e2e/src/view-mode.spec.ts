import type { Page } from '@playwright/test';
import {
  clickCanvas,
  dragCanvas,
  expect,
  localEntry,
  type StoredDiagram,
  test,
} from './fixtures';

const threeNodes = (): StoredDiagram => ({
  diagramName: 'Seeded',
  graph: {
    nodes: [
      { id: 'n0', x: -30, y: 0 },
      { id: 'n1', x: 30, y: 0 },
      { id: 'n2', x: 0, y: 40 },
    ].map(({ id, x, y }) => ({
      id,
      position: { x, y },
      caption: '',
      labels: [],
      properties: {},
      style: id === 'n0' ? { 'node-color': '#ff0000' } : {},
    })),
    relationships: [
      { id: 'r0', fromId: 'n0', toId: 'n1' },
      { id: 'r1', fromId: 'n1', toId: 'n2' },
      { id: 'r2', fromId: 'n2', toId: 'n0' },
    ].map((ends) => ({ ...ends, type: '', properties: {}, style: {} })),
    style: {},
  },
});

const positions = (diagram: StoredDiagram | null) =>
  diagram?.graph.nodes.map(({ position }) => position);
const captions = (diagram: StoredDiagram | null) =>
  diagram?.graph.nodes.map(({ caption }) => caption);

const toolbar = (page: Page) =>
  page.getByRole('toolbar', { name: 'View mode' });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const undo = (page: Page) => page.locator('button:has(.undo.icon)').first();
const redo = (page: Page) => page.locator('button:has(.redo.icon)');

/** The centre of the red node n0, relative to the centre of the canvas. */
const redNode = (page: Page) =>
  page.evaluate((): [number, number] => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    const { width, height } = canvas;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const { data } = context.getImageData(0, 0, width, height);
    let [count, sumX, sumY] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0) {
        count++;
        sumX += (i / 4) % width;
        sumY += Math.floor(i / 4 / width);
      }
    }
    return [sumX / count - width / 2, sumY / count - height / 2];
  });

const enterViewMode = async (page: Page) => {
  await button(page, 'View').click();
  await expect(toolbar(page)).toHaveAttribute('data-moving', 'false', {
    timeout: 20_000,
  });
};

// The layout takes about five seconds to come to rest, several times per test
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page, seed }) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: threeNodes() });
  await page.goto('/');
  await expect(button(page, 'View')).toBeEnabled();
});

test('the user explores the live layout and keeps it', async ({
  page,
  storedDiagram,
}) => {
  const drawn = positions(threeNodes());
  await enterViewMode(page);
  await expect(page.getByLabel('Density')).toBeFocused();
  await expect(undo(page)).toBeDisabled();
  expect(positions(await storedDiagram())).toEqual(drawn);

  // The drag moves and pins only the dragged node, and the marker frees it
  await page.keyboard.press('Control+a');
  await expect(button(page, 'Delete')).toBeDisabled();
  const [x, y] = await redNode(page);
  await dragCanvas(page, [x, y], [x + 40, y + 30]);
  await expect(button(page, 'Unpin all')).toBeEnabled();
  await expect(toolbar(page)).toHaveAttribute('data-moving', 'false', {
    timeout: 20_000,
  });
  const [pinnedX, pinnedY] = await redNode(page);
  expect(Math.abs(pinnedX - x - 40)).toBeLessThan(2);
  expect(Math.abs(pinnedY - y - 30)).toBeLessThan(2);
  const corner = 54 * Math.SQRT1_2;
  await clickCanvas(page, pinnedX + corner, pinnedY - corner);
  await expect(button(page, 'Unpin all')).toBeDisabled();

  await clickCanvas(page, -380, 280);
  await clickCanvas(page, ...(await redNode(page)));
  const caption = page
    .locator('aside .field')
    .filter({ has: page.locator('> label:text-is("Caption")') })
    .locator('input');
  await caption.fill('Camp');
  await expect
    .poll(async () => captions(await storedDiagram()))
    .toEqual(['Camp', '', '']);
  await undo(page).click();
  await expect
    .poll(async () => captions(await storedDiagram()))
    .toEqual(['', '', '']);
  await expect(undo(page)).toBeDisabled();
  await redo(page).click();
  await expect
    .poll(async () => captions(await storedDiagram()))
    .toContain('Camp');
  expect(positions(await storedDiagram())).toEqual(drawn);

  await button(page, 'Keep layout and edit').click();
  await expect(toolbar(page)).toHaveCount(0);
  await expect(button(page, 'View')).toBeFocused();
  await expect
    .poll(async () => positions(await storedDiagram()))
    .not.toEqual(drawn);
  const kept = positions(await storedDiagram());
  await undo(page).click();
  await expect
    .poll(async () => positions(await storedDiagram()))
    .toEqual(drawn);
  await redo(page).click();
  await expect.poll(async () => positions(await storedDiagram())).toEqual(kept);

  await page.reload();
  await expect(button(page, 'View')).toBeEnabled();
  await expect(toolbar(page)).toHaveCount(0);
  const reloaded = await storedDiagram();
  expect(positions(reloaded)).toEqual(kept);
  expect(captions(reloaded)).toContain('Camp');
});

test('the user resets the layout, and edit-only keys do nothing', async ({
  page,
  storedDiagram,
}) => {
  const drawn = positions(threeNodes());
  await enterViewMode(page);
  const slider = page.getByLabel('Density');
  await slider.press('End');
  await expect(slider).toHaveValue('100');
  await expect(toolbar(page)).toHaveAttribute('data-moving', 'true');

  await clickCanvas(page, 0, 250);
  await expect(slider).not.toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+d');

  await button(page, 'Reset layout and edit').click();
  await expect(toolbar(page)).toHaveCount(0);
  await page.reload();
  await expect(button(page, 'View')).toBeEnabled();
  expect(positions(await storedDiagram())).toEqual(drawn);
});

test('the "View" button keeps its own keys', async ({
  page,
  storedDiagram,
}) => {
  const view = button(page, 'View');
  await clickCanvas(page, ...(await redNode(page)));
  await page
    .locator('aside .field')
    .filter({ has: page.locator('> label:text-is("Caption")') })
    .locator('input')
    .fill('Camp');
  await expect
    .poll(async () => captions(await storedDiagram()))
    .toEqual(['Camp', '', '']);

  // Back from view mode, the focus is on "View" and the node is still selected
  await enterViewMode(page);
  await button(page, 'Reset layout and edit').click();
  await expect(view).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  await expect(page.locator('aside')).toContainText(/Selection:\s*nodes:\s*1/);

  await page.keyboard.press('Enter');
  await expect(toolbar(page)).toBeVisible();
  await button(page, 'Reset layout and edit').click();
  await expect(view).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toolbar(page)).toBeVisible();
  await button(page, 'Reset layout and edit').click();
  await expect(view).toBeFocused();

  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => captions(await storedDiagram()))
    .not.toEqual(['Camp', '', '']);

  await clickCanvas(page, -380, 280);
  await expect(view).not.toBeFocused();
});

test('a visit leaves no trace in the stored diagram, also after a reload', async ({
  page,
  storedDiagram,
}) => {
  const view = button(page, 'View');
  const unpinAll = button(page, 'Unpin all');
  const slider = page.getByLabel('Density');
  const selected = page.locator('aside');
  // Longer than the delay before a change is saved
  const afterAutosave = () => page.waitForTimeout(1000);
  const distanceTo = async ([x, y]: [number, number]) => {
    const [nowX, nowY] = await redNode(page);
    return Math.hypot(nowX - x, nowY - y);
  };

  // A change from before the visit, which view mode must not undo
  await clickCanvas(page, ...(await redNode(page)));
  await page
    .locator('aside .field')
    .filter({ has: page.locator('> label:text-is("Caption")') })
    .locator('input')
    .fill('Camp');
  await expect
    .poll(async () => captions(await storedDiagram()))
    .toEqual(['Camp', '', '']);
  await clickCanvas(page, -380, 280);
  const before = await storedDiagram();
  const drawnOnScreen = await redNode(page);

  await enterViewMode(page);
  await expect(undo(page)).toBeDisabled();
  await page.keyboard.press('Control+z');

  const [x, y] = await redNode(page);
  await dragCanvas(page, [x, y], [x + 120, y + 90]);
  await expect(unpinAll).toBeEnabled();
  await slider.press('End');
  await expect(toolbar(page)).toHaveAttribute('data-moving', 'false', {
    timeout: 20_000,
  });

  // "Unpin all" frees the node, which then leaves the place it was dropped at
  const pinnedAt = await redNode(page);
  await unpinAll.click();
  await expect(unpinAll).toBeDisabled();
  await expect.poll(() => distanceTo(pinnedAt)).toBeGreaterThan(5);
  await expect(toolbar(page)).toHaveAttribute('data-moving', 'false', {
    timeout: 20_000,
  });

  // Arrow keys only move the selection, and Delete does nothing
  await clickCanvas(page, -380, 280);
  await page.keyboard.press('Control+a');
  await expect(selected).toContainText(/nodes:\s*3/);
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  await expect(selected).toContainText(/nodes:\s*3/);

  const [againX, againY] = await redNode(page);
  await dragCanvas(page, [againX, againY], [againX - 60, againY + 40]);
  await expect(unpinAll).toBeEnabled();
  await afterAutosave();
  expect(await storedDiagram()).toEqual(before);

  // A reload in view mode opens the drawn diagram in edit mode
  await page.reload();
  await expect(view).toBeEnabled();
  await expect(toolbar(page)).toHaveCount(0);
  await expect.poll(() => distanceTo(drawnOnScreen)).toBeLessThan(2);
  await afterAutosave();
  expect(await storedDiagram()).toEqual(before);

  // A new visit starts fresh, and "Reset" brings the drawn layout back
  await enterViewMode(page);
  await expect(slider).toHaveValue('50');
  await expect(unpinAll).toBeDisabled();
  expect(await distanceTo(drawnOnScreen)).toBeGreaterThan(5);
  await button(page, 'Reset layout and edit').click();
  await expect.poll(() => distanceTo(drawnOnScreen)).toBeLessThan(2);
  await afterAutosave();
  expect(await storedDiagram()).toEqual(before);
});

test('edit-only controls and gestures are unavailable, and the view is announced', async ({
  page,
  storedDiagram,
}) => {
  const view = button(page, 'View');
  const unavailable = async (name: string) => {
    await expect(button(page, name)).toBeDisabled();
    await expect(
      page.getByTitle('Available in edit mode').filter({ hasText: name })
    ).toHaveCount(1);
  };
  const announced = page.locator('[aria-live="polite"]');
  // Opening the diagram fills in the style defaults and saves them
  await page.waitForTimeout(1000);
  const before = await storedDiagram();

  await enterViewMode(page);
  await expect(announced).toHaveText('View mode');
  await expect(view).toBeDisabled();
  await expect(page.getByTitle('You are in view mode')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(toolbar(page)).toBeVisible();

  await unavailable('Add Node');
  await expect(
    page.locator('.item[title="Available in edit mode"]')
  ).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Control+a');
  for (const name of ['Delete', 'Duplicate', 'Reverse']) {
    await unavailable(name);
  }

  // A drag from the ring of a node and a double-click draw and edit nothing
  await clickCanvas(page, -380, 280);
  const [x, y] = await redNode(page);
  await dragCanvas(page, [x - 59, y], [-380, -200]);
  const canvas = await page.locator('canvas').boundingBox();
  if (!canvas) throw new Error('The canvas is not visible');
  const [nodeX, nodeY] = await redNode(page);
  await page.mouse.dblclick(
    canvas.x + canvas.width / 2 + nodeX,
    canvas.y + canvas.height / 2 + nodeY
  );
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await storedDiagram()).toEqual(before);

  await clickCanvas(page, -380, 280);
  await button(page, 'Reset layout and edit').click();
  await expect(announced).toHaveText('Edit mode');
  await expect(button(page, 'Add Node')).toBeEnabled();

  // Without a node, "View" is unavailable and says why
  await clickCanvas(page, -380, 280);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(view).toBeDisabled();
  await expect(
    page.getByTitle('Add or show a node to use view mode')
  ).toHaveCount(1);
});

test('"View" is marked as pressed in view mode', async ({ page }) => {
  await button(page, 'View').click();
  await expect(toolbar(page)).toBeVisible();
  await expect(button(page, 'View')).toHaveAttribute('aria-pressed', 'true');
});
