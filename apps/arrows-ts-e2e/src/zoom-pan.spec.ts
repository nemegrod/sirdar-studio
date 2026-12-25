import type { Page } from '@playwright/test';
import {
  clickCanvas,
  dragCanvas,
  expect,
  localEntry,
  type StoredDiagram,
  test,
} from './fixtures';

type Point = [number, number];

// n0 is red, so that its place on the canvas can be read from the pixels
const diagram = (notation: 'LPG' | 'RDF'): StoredDiagram => {
  const rdf = notation === 'RDF';
  const node = (id: string, x: number, color: string, layer: string) => ({
    id,
    position: { x, y: 0 },
    caption: '',
    labels: [],
    properties: {},
    style: { 'node-color': color },
    ...(rdf ? { layer } : {}),
  });
  return {
    diagramName: 'Seeded',
    graph: {
      ...(rdf
        ? {
            notation: 'RDF',
            rdf: {
              baseIri: 'http://example.org/',
              prefixes: [],
              objectProperties: [],
            },
          }
        : {}),
      nodes: [
        node('n0', -130, '#ff0000', 'ontology'),
        node('n1', 130, '#0000ee', 'assets'),
      ],
      relationships: [
        {
          id: 'r0',
          fromId: 'n1',
          toId: 'n0',
          type: rdf ? 'rdf:type' : '',
          properties: {},
          style: {},
        },
      ],
      style: {},
    },
  };
};

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const zoomGroup = (page: Page) => page.getByRole('group', { name: 'Zoom' });
const toolbar = (page: Page) =>
  page.getByRole('toolbar', { name: 'View mode' });
const atRest = (page: Page) =>
  expect(toolbar(page)).toHaveAttribute('data-moving', 'false', {
    timeout: 20_000,
  });

const scale = async (page: Page) =>
  Number(await page.locator('canvas').getAttribute('data-scale'));
const canvasBox = async (page: Page) => {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  return box;
};
/** Moves the pointer to a place relative to the centre of the canvas. */
const pointAt = async (page: Page, [x, y]: Point) => {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width / 2 + x, box.y + box.height / 2 + y, {
    steps: 8,
  });
};
const rightDrag = async (page: Page, from: Point, to: Point) => {
  await pointAt(page, from);
  await page.mouse.down({ button: 'right' });
  await pointAt(page, to);
  await page.mouse.up({ button: 'right' });
};
const ctrlNotch = async (page: Page, deltaY: number) => {
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
};

/** The centre of the red node, relative to the centre of the canvas. */
const redNode = (page: Page) =>
  page.evaluate((): Point => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    const { width, height, clientWidth } = canvas;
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
    const ratio = width / clientWidth;
    return [
      (sumX / count - width / 2) / ratio,
      (sumY / count - height / 2) / ratio,
    ];
  });
const expectRedAt = async (page: Page, [x, y]: Point) =>
  expect
    .poll(async () => {
      const [nowX, nowY] = await redNode(page);
      return Math.hypot(nowX - x, nowY - y);
    })
    .toBeLessThan(2);

test.describe.configure({ timeout: 120_000 });

for (const notation of ['LPG', 'RDF'] as const) {
  test(`${notation}: zoom, right-button panning and a view that stays`, async ({
    page,
    seed,
    storedDiagram,
  }) => {
    await seed([localEntry('seeded', 'Seeded')], {
      seeded: diagram(notation),
    });
    await page.goto('/');
    await expect(button(page, 'View')).toBeEnabled();
    // Every menu request that the browser would have answered
    await page.evaluate(() => {
      const menus: boolean[] = [];
      Object.assign(window, { menus });
      window.addEventListener('contextmenu', (event) =>
        menus.push(event.defaultPrevented)
      );
    });
    // Longer than the delay before a change is saved
    await page.waitForTimeout(1000);
    const before = await storedDiagram();
    const home = await redNode(page);
    expect(await scale(page)).toBe(1);

    // One notch is 10 % around the pointer, and one notch back undoes it
    const zoomOut = button(page, 'Zoom out');
    await expect(zoomGroup(page)).toBeVisible();
    await expect(zoomOut).toHaveAttribute('aria-disabled', 'true');
    await expect(zoomOut).toHaveAttribute(
      'title',
      'The drawing is at its smallest size'
    );
    await pointAt(page, home);
    await ctrlNotch(page, -120);
    await expect.poll(() => scale(page)).toBeCloseTo(1.1, 6);
    await expectRedAt(page, home);
    await ctrlNotch(page, 120);
    await expect.poll(() => scale(page)).toBeCloseTo(1, 6);

    // A pinch, which has no real Ctrl key, follows its amount
    await page.locator('canvas').dispatchEvent('wheel', {
      ctrlKey: true,
      deltaY: -5,
    });
    await expect.poll(() => scale(page)).toBeCloseTo(Math.exp(0.05), 6);
    await button(page, 'Fit').click();
    await expect.poll(() => scale(page)).toBe(1);

    // The controls step around the middle of the canvas
    await button(page, 'Zoom in').click();
    await expect.poll(() => scale(page)).toBeCloseTo(1.1, 6);
    await expectRedAt(page, [home[0] * 1.1, home[1] * 1.1]);
    await zoomOut.click();
    await expect.poll(() => scale(page)).toBeCloseTo(1, 6);
    await button(page, 'Fit').click();
    await expectRedAt(page, home);

    // Right-button drag from a node, and from empty canvas to outside it
    const [x, y] = home;
    await rightDrag(page, [x, y], [x + 60, y + 40]);
    await expectRedAt(page, [x + 60, y + 40]);
    const box = await canvasBox(page);
    const outside = box.width / 2 + 100;
    await rightDrag(page, [outside - 200, -200], [outside, -200]);
    await expectRedAt(page, [x + 260, y + 40]);
    await pointAt(page, [0, 100]);
    await expectRedAt(page, [x + 260, y + 40]);
    // From the arrow, whose middle is 130 right of the red node
    await rightDrag(page, [x + 390, y + 40], [x + 370, y + 40]);
    await expectRedAt(page, [x + 240, y + 40]);
    await rightDrag(page, [x + 370, y + 40], [x + 390, y + 40]);
    // A right click without a drag
    await pointAt(page, [0, 200]);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await expectRedAt(page, [x + 260, y + 40]);
    const menus = await page.evaluate(
      () => (window as unknown as { menus: boolean[] }).menus
    );
    expect(menus.length).toBeGreaterThan(0);
    expect(menus).not.toContain(false);
    await expect(page.locator('aside')).not.toContainText('Selection:');
    await page.waitForTimeout(1000);
    expect(await storedDiagram()).toEqual(before);

    // The wheel without Ctrl goes past the edges, and Fit brings all back
    await pointAt(page, [0, 0]);
    await page.mouse.wheel(3000, 0);
    await expect.poll(async () => (await redNode(page))[0]).toBeNaN();
    await button(page, 'Fit').click();
    await expectRedAt(page, home);

    // Zoomed in, an added node is visible and the view does not move
    for (let step = 0; step < 4; step++) {
      await button(page, 'Zoom in').click();
    }
    const placed = await scale(page);
    const redPlaced = await redNode(page);
    const add = async (name: string, count: number) => {
      await button(page, name).click();
      await expect
        .poll(async () => (await storedDiagram())?.graph.nodes.length)
        .toBe(count);
      const nodes = (await storedDiagram())?.graph.nodes ?? [];
      const red = nodes[0].position;
      const added = nodes[count - 1].position;
      expect(await scale(page)).toBe(placed);
      await expectRedAt(page, redPlaced);
      const radius = 54 * placed;
      expect(
        Math.abs(redPlaced[0] + placed * (added.x - red.x))
      ).toBeLessThanOrEqual(box.width / 2 - radius);
      expect(
        Math.abs(redPlaced[1] + placed * (added.y - red.y))
      ).toBeLessThanOrEqual(box.height / 2 - radius);
    };
    if (notation === 'RDF') {
      await add('Add class', 3);
      // The panel offers to add while nothing is selected
      await clickCanvas(page, 0, -280);
      await page.getByRole('radio', { name: 'Make Assets active' }).check();
      await add('Add individual', 4);
    } else {
      await add('Add Node', 3);
    }

    // Duplicate and delete leave the view
    const count = async () => (await storedDiagram())?.graph.nodes.length;
    const nodesNow = (await count()) as number;
    await clickCanvas(page, ...redPlaced);
    await page.keyboard.press('Control+d');
    await expect.poll(count).toBe(nodesNow + 1);
    await page.keyboard.press('Delete');
    await expect.poll(count).toBe(nodesNow);
    expect(await scale(page)).toBe(placed);
    await expectRedAt(page, redPlaced);

    // So do view mode, its slider and the way back
    await button(page, 'View').click();
    await atRest(page);
    expect(await scale(page)).toBe(placed);
    await expect(zoomGroup(page)).toBeVisible();

    // A pinned node: a right drag from its marker pans and frees nothing
    await button(page, 'Fit').click();
    await atRest(page);
    const fitScale = await scale(page);
    const [redX, redY] = await redNode(page);
    await dragCanvas(page, [redX, redY], [redX + 30, redY + 30]);
    await expect(button(page, 'Unpin all')).toBeEnabled();
    await atRest(page);
    const pinned = await redNode(page);
    const corner = 54 * fitScale * Math.SQRT1_2;
    const marker: Point = [pinned[0] + corner, pinned[1] - corner];
    await rightDrag(page, marker, [marker[0] + 50, marker[1] + 20]);
    await expectRedAt(page, [pinned[0] + 50, pinned[1] + 20]);
    await expect(button(page, 'Unpin all')).toBeEnabled();

    // The slider moves the nodes and leaves the placed view
    const panned = await scale(page);
    const slider = page.getByLabel('Density');
    await slider.press('End');
    await atRest(page);
    expect(await scale(page)).toBe(panned);

    // Fit makes the view follow the layout again
    await button(page, 'Fit').click();
    const followed = await scale(page);
    await slider.press('Home');
    await atRest(page);
    await expect.poll(() => scale(page)).not.toBe(followed);

    await button(page, 'Zoom in').click();
    const inViewMode = await scale(page);
    await button(page, 'Reset layout and edit').click();
    await expect(toolbar(page)).toHaveCount(0);
    expect(await scale(page)).toBe(inViewMode);
  });
}
