import type { Page } from '@playwright/test';
import {
  clickCanvas,
  dialog,
  expect,
  localEntry,
  savedStatus,
  test,
  type StoredDiagram,
} from './fixtures';

const white = '#ffffff';
const green = '#00cc44';
const red = '#cc0000';
const blue = '#0000ee';

type Point = [number, number];
const at = {
  animal: [-150, -100] as Point,
  pet: [150, -100] as Point,
  rex: [-150, 100] as Point,
  tom: [150, 100] as Point,
};

// A diagram as a version without class styles saved it: rex is first an Animal
// and then a Pet, and tom has a colour and a font weight of its own.
const olderZoo = () => {
  const node = (
    id: string,
    caption: string,
    layer: string,
    [x, y]: Point,
    style: Record<string, unknown> = {}
  ) => ({
    id,
    position: { x, y },
    caption,
    labels: [],
    properties: {},
    style,
    layer,
  });
  const type = (id: string, fromId: string, toId: string) => ({
    id,
    fromId,
    toId,
    type: 'rdf:type',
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
        objectProperties: [],
      },
      nodes: [
        node('n0', 'Animal', 'ontology', at.animal, {
          'node-color': '#888800',
          'caption-font-weight': 'bold',
        }),
        node('n1', 'Pet', 'ontology', at.pet),
        node('n2', 'rex', 'assets', at.rex),
        node('n3', 'tom', 'assets', at.tom, {
          'node-color': red,
          'caption-font-weight': 'normal',
        }),
      ],
      relationships: [
        type('r0', 'n2', 'n0'),
        type('r1', 'n2', 'n1'),
        type('r2', 'n3', 'n0'),
      ],
      style: {},
    },
  } as unknown as StoredDiagram;
};

/** The most frequent colour of the canvas close to a node. */
const fill = (page: Page, position: Point) =>
  page.evaluate(([x, y]) => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const { data } = context.getImageData(
      canvas.width / 2 + x - 30,
      canvas.height / 2 + y - 30,
      60,
      60
    );
    const counts = new Map<string, number>();
    for (let i = 0; i < data.length; i += 4) {
      const colour =
        '#' +
        [data[i], data[i + 1], data[i + 2]]
          .map((part) => part.toString(16).padStart(2, '0'))
          .join('');
      counts.set(colour, (counts.get(colour) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }, position);

/** The number of pixels of a colour, on the canvas or in the PNG preview. */
const pixels = (page: Page, colour: string, selector = 'canvas') =>
  page.evaluate(
    async ([colour, selector]) => {
      const source = document.querySelector(selector) as
        | HTMLCanvasElement
        | HTMLImageElement;
      let canvas = source as HTMLCanvasElement;
      if (source instanceof HTMLImageElement) {
        await source.decode();
        canvas = document.createElement('canvas');
        canvas.width = source.naturalWidth;
        canvas.height = source.naturalHeight;
        canvas.getContext('2d')?.drawImage(source, 0, 0);
      }
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const [r, g, b] = [1, 3, 5].map((i) =>
        parseInt(colour.slice(i, i + 2), 16)
      );
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === r && data[i + 1] === g && data[i + 2] === b) count++;
      }
      return count;
    },
    [colour, selector]
  );

/** Forgets the texts drawn so far, and gives those drawn from then on. */
const forgetWords = (page: Page) =>
  page.evaluate(() => ((window as unknown as { words: string[] }).words = []));
const words = (page: Page) =>
  page.evaluate(() => (window as unknown as { words: string[] }).words);

const panel = (page: Page) => page.locator('aside');
const row = (page: Page, key: string) =>
  panel(page)
    .locator('tr')
    .filter({ has: page.getByText(`${key}:`, { exact: true }) });
const useClassValue = (page: Page, key: string) =>
  panel(page).getByRole('button', {
    name: `Use the value of Animal for ${key}`,
  });
const undo = (page: Page) => page.locator('button:has(.undo.icon)').first();
const select = async (page: Page, position: Point) => {
  await clickCanvas(page, 0, 250);
  await clickCanvas(page, ...position);
};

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
const svg = async (page: Page) => {
  const link = dialog(page).getByRole('link', { name: 'Download' });
  await expect(link).toHaveAttribute('download', 'Zoo.svg');
  const href = (await link.getAttribute('href')) as string;
  return Buffer.from(href.split(',')[1], 'base64').toString('utf8');
};
/** Fill and radius of the disc that a picture draws for a node. */
const disc = (page: Page, picture: string, [x, y]: Point) =>
  page.evaluate(
    ([picture, x, y]) => {
      const root = new DOMParser().parseFromString(
        picture as string,
        'image/svg+xml'
      );
      const circle = Array.from(root.querySelectorAll('circle'))
        .filter(
          (c) =>
            Number(c.getAttribute('cx')) === x &&
            Number(c.getAttribute('cy')) === y
        )
        .sort(
          (a, b) => Number(b.getAttribute('r')) - Number(a.getAttribute('r'))
        )[0];
      // The adaptor can put the fill on a group around the circle
      const fill = circle.closest('[fill]')?.getAttribute('fill');
      return [fill, Number(circle.getAttribute('r'))];
    },
    [picture, x, y] as const
  );

test('individuals follow the style of their class, and type arrows read rdf:type', async ({
  page,
  seed,
  storedDiagram,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const target = window as unknown as { words: string[] };
    target.words = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      target.words.push(text);
      return fillText.call(this, text, ...(rest as [number, number]));
    };
  });
  await seed([localEntry('seeded', 'Zoo')], { seeded: olderZoo() });
  const style = async (id: string) =>
    (await storedDiagram())?.graph.nodes.find((n) => n.id === id)?.style;
  const looksAsBefore = async () => {
    await expect.poll(() => fill(page, at.rex)).toBe(white);
    await expect.poll(() => fill(page, at.tom)).toBe(red);
    await openExport(page, 'SVG');
    const picture = await svg(page);
    expect(await disc(page, picture, at.rex)).toEqual([white, 52]);
    expect(await disc(page, picture, at.tom)).toEqual([red, 52]);
    expect(picture).toContain('>rdf:type</text>');
    await close(page);
  };

  // An older diagram looks as before, apart from the label, when opened, and
  // after it is saved and reloaded
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await expect.poll(() => words(page)).toContain('rdf:type');
  await looksAsBefore();
  // The text cannot be edited, neither in the panel nor on the canvas
  const label: Point = [at.rex[0], 0];
  await select(page, label);
  await expect(panel(page)).toContainText(
    'Says that the individual belongs to the class. It cannot be changed.'
  );
  await page.locator('canvas').dblclick({
    position: await page.locator('canvas').evaluate(
      (canvas, [x, y]) => ({
        x: canvas.clientWidth / 2 + x,
        y: canvas.clientHeight / 2 + y,
      }),
      label
    ),
  });
  await expect(
    page.locator('input[value="rdf:type"]:not([readonly])')
  ).toHaveCount(0);
  await expect(page.locator('textarea')).toHaveCount(0);
  await select(page, at.pet);
  await panel(page)
    .getByRole('textbox', { name: 'Label 1', exact: true })
    .fill('Pets');
  await expect
    .poll(async () => (await storedDiagram())?.graph)
    .toMatchObject({
      rdf: { followsClassStyle: true },
      nodes: [{}, { caption: 'Pets' }, {}, {}],
    });
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  await looksAsBefore();

  // A change on the class reaches its individuals, and undo takes it back
  await select(page, at.animal);
  await row(page, 'node-color').locator('input').fill(green);
  await expect.poll(() => fill(page, at.rex)).toBe(green);
  await expect.poll(() => fill(page, at.tom)).toBe(red);
  await undo(page).click();
  await expect.poll(() => fill(page, at.rex)).toBe(white);
  await page.locator('button:has(.redo.icon)').click();
  await expect.poll(() => fill(page, at.rex)).toBe(green);
  // Own colour with the size of the class
  await select(page, at.animal);
  await row(page, 'radius').locator('input').fill('70');
  await openExport(page, 'SVG');
  let picture = await svg(page);
  expect(await disc(page, picture, at.rex)).toEqual([green, 72]);
  expect(await disc(page, picture, at.tom)).toEqual([red, 72]);
  // The class keeps its inner ring, and the individual takes none over
  const circles = ([x, y]: Point) =>
    picture.split(`<circle cx="${x}" cy="${y}"`).length - 1;
  expect([circles(at.animal), circles(at.rex)]).toEqual([2, 1]);
  await close(page);
  expect(await style('n2')).toEqual({});

  // The button back to the class value, and undo
  await select(page, at.tom);
  await useClassValue(page, 'node-color').click();
  await expect.poll(() => fill(page, at.tom)).toBe(green);
  await expect(row(page, 'node-color').locator('input')).toBeFocused();
  await expect(row(page, 'node-color')).toContainText('From Animal');
  await undo(page).click();
  await expect.poll(() => fill(page, at.tom)).toBe(red);
  // Undo empties the selection
  await select(page, at.tom);
  await expect(useClassValue(page, 'node-color')).toBeVisible();

  // After the button, Delete on the editor keeps the node, and the option that
  // was chosen before can be chosen again
  const weight = row(page, 'caption-font-weight');
  const choose = async (option: string) => {
    await weight.locator('.ui.dropdown').click();
    await weight.getByRole('option', { name: option, exact: true }).click();
  };
  await useClassValue(page, 'caption-font-weight').click();
  await expect(weight.getByRole('listbox')).toBeFocused();
  await expect(weight).toContainText('From Animal');
  await page.keyboard.press('Delete');
  await choose('normal');
  await expect
    .poll(async () => (await style('n3'))?.['caption-font-weight'])
    .toBe('normal');
  expect((await storedDiagram())?.graph.nodes).toHaveLength(4);

  // The first type decides, and the second after its removal
  await select(page, at.pet);
  await row(page, 'node-color').locator('input').fill(blue);
  await expect.poll(() => fill(page, at.pet)).toBe(blue);
  expect(await fill(page, at.rex)).toBe(green);
  await select(page, at.rex);
  await expect(row(page, 'node-color')).toContainText('From Animal');
  await panel(page)
    .getByRole('button', { name: 'Remove type :Animal' })
    .click();
  await expect.poll(() => fill(page, at.rex)).toBe(blue);
  await expect(row(page, 'node-color')).toContainText('From Pets');
  await undo(page).click();
  await expect.poll(() => fill(page, at.rex)).toBe(green);

  // PNG, with the label; then Ontology hidden, on canvas, in SVG and in PNG
  await forgetWords(page);
  await openExport(page, 'PNG');
  await expect(dialog(page).locator('img')).toHaveCount(3);
  await expect.poll(() => words(page)).toContain('rdf:type');
  await close(page);
  await page.getByRole('checkbox', { name: 'Show Ontology' }).uncheck();
  // The view can move when a layer is hidden, so the colour is counted
  await expect.poll(() => pixels(page, green)).toBeGreaterThan(1000);
  await openExport(page, 'SVG');
  picture = await svg(page);
  expect(await disc(page, picture, at.rex)).toEqual([green, 72]);
  await openTab(page, 'PNG');
  await expect(dialog(page).locator('img')).toHaveCount(3);
  // No class is drawn, so the colour is that of rex
  expect(await pixels(page, green, '.ui.modal.visible img')).toBeGreaterThan(
    1000
  );
  await close(page);

  // View mode
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect.poll(() => pixels(page, green)).toBeGreaterThan(1000);
  await forgetWords(page);
  await page.getByRole('checkbox', { name: 'Show Ontology' }).check();
  await expect.poll(() => words(page)).toContain('rdf:type');
  await expect.poll(() => pixels(page, red)).toBeGreaterThan(1000);

  // Reload
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  await expect.poll(() => fill(page, at.rex)).toBe(green);
  await expect.poll(() => fill(page, at.tom)).toBe(red);
});
