import { writeFileSync, mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import {
  dialog,
  expect,
  localEntry,
  savedStatus,
  test,
  twoNodes,
  type StoredDiagram,
} from './fixtures';

// FR-043, LLD 5.15: classes of an RDF diagram drawn as tables. The sizes are
// those of UX-T2 at the theme's settings: radius 80, border 2, header 40,
// row 28, padding 11.2. A class is never lower than it is wide.
const halfWidth = 82;
const headerHeight = 40;
const rowHeight = 28;
const padding = 11.2;
const tableHeight = (rows: number) =>
  Math.max(2 * 80, headerHeight + rows * rowHeight) + 4;

// Set TABLE_THEME_OUT to keep the pictures for a check by eye
const out = process.env.TABLE_THEME_OUT;
const keep = (name: string, content: string | Buffer) => {
  if (!out) return;
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/${name}`, content);
};

type Point = [number, number];
const book: Point = [-180, -90];
const author: Point = [180, -90];
const dune: Point = [-180, 160];

const node = (
  id: string,
  caption: string,
  layer: string,
  [x, y]: Point,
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

const rdfDiagram = (nodes: unknown[], relationships: unknown[], rdf = {}) =>
  ({
    diagramName: 'Library',
    graph: {
      notation: 'RDF',
      rdf: {
        baseIri: 'http://example.org/',
        prefixes: [],
        objectProperties: [],
        followsClassStyle: true,
        nodeLabels: true,
        ...rdf,
      },
      nodes,
      relationships,
      style: {},
    },
  } as unknown as StoredDiagram);

const arrow = (id: string, fromId: string, toId: string, type: string) => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
  style: {},
});

const library = () =>
  rdfDiagram(
    [
      node('n0', 'Book', 'ontology', book, {
        title: 'xsd:string',
        originalPublicationDate: 'xsd:dateTimeStamp',
        isbn: '',
      }),
      node('n1', 'Author', 'ontology', author),
      node('n2', 'Dune', 'assets', dune),
    ],
    [arrow('r0', 'n0', 'n1', 'writtenBy'), arrow('r1', 'n2', 'n0', 'rdf:type')]
  );

/**
 * Keeps the view of the canvas, taken from the name of the class "Author": a
 * table draws its texts at their place in the diagram, without a transform of
 * its own.
 */
const watchCanvas = (page: Page) =>
  page.addInitScript(() => {
    const target = window as unknown as {
      view: number[];
      author: number[];
      words: string[];
    };
    target.words = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (this.canvas.isConnected) {
        if (text === 'Author') {
          const { a, e, f } = this.getTransform();
          target.view = [a, e, f];
          target.author = rest.slice(0, 2) as number[];
        }
        target.words.push(text);
      }
      return fillText.call(this, text, ...(rest as [number, number]));
    };
  });

/** Where the name of the class "Author", at the left of its header, was drawn. */
const placeOfAuthor = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { author: Point }).author
  ) as Promise<Point>;

/** Where on the page a point of the diagram is drawn. */
const onPage = async (page: Page, [x, y]: Point) => {
  const [a, e, f] = await page.evaluate(
    () => (window as unknown as { view: number[] }).view
  );
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  return { x: box.x + a * x + e, y: box.y + a * y + f };
};
const click = async (page: Page, point: Point) => {
  const { x, y } = await onPage(page, point);
  await page.mouse.click(x, y);
};
const nothing = (page: Page) => click(page, [0, 90]);

const panel = (page: Page) => page.locator('aside');
const undo = (page: Page) => page.locator('button:has(.undo.icon)').first();
const label = (page: Page) =>
  panel(page).getByRole('textbox', { name: 'Label 1', exact: true });

/** The card of a theme: the framed picture above its name. */
const card = (page: Page, name: string): Locator =>
  panel(page)
    .getByText(name, { exact: true })
    .locator('xpath=preceding-sibling::div[1]');

const openExport = async (page: Page, tab: string) => {
  await page.getByRole('button', { name: 'Download / Export' }).click();
  await dialog(page)
    .locator('.menu .item')
    .getByText(tab, { exact: true })
    .click();
};
const close = async (page: Page) => {
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);
};

/** The exported SVG, with what it draws. */
const exportSvg = async (page: Page) => {
  await openExport(page, 'SVG');
  const link = dialog(page).getByRole('link', { name: 'Download' });
  await expect(link).toHaveAttribute('download', 'Library.svg');
  const href = (await link.getAttribute('href')) as string;
  const source = Buffer.from(href.split(',')[1], 'base64').toString('utf8');
  await close(page);
  const content = await page.evaluate((source) => {
    const holder = document.createElement('div');
    holder.innerHTML = source.slice(source.indexOf('<svg'));
    document.body.appendChild(holder);
    const root = holder.querySelector('svg') as SVGSVGElement;
    const number = (element: Element, name: string) =>
      Math.round(Number(element.getAttribute(name)) * 100) / 100;
    const fillOf = (element: Element) =>
      element.closest('[fill]')?.getAttribute('fill')?.toUpperCase();
    const rects = Array.from(root.querySelectorAll('rect')).map((r) => ({
      x: number(r, 'x'),
      y: number(r, 'y'),
      width: number(r, 'width'),
      height: number(r, 'height'),
      fill: fillOf(r),
    }));
    const circles = Array.from(root.querySelectorAll('circle')).map((c) => ({
      x: number(c, 'cx'),
      y: number(c, 'cy'),
      r: number(c, 'r'),
    }));
    const texts = Array.from(root.querySelectorAll('text')).map((t) => ({
      text: t.textContent ?? '',
      x: number(t, 'x'),
      y: number(t, 'y'),
      // All texts of the node that this one belongs to
      ofNode: Array.from(
        t.closest('.node')?.querySelectorAll('text') ?? [],
        (other) => other.textContent
      ),
      // The extent of the text, in diagram units
      left: t.getBBox().x,
      right: t.getBBox().x + t.getBBox().width,
      size: Number(t.closest('[font-size]')?.getAttribute('font-size')),
    }));
    // The extent, in diagram units, of everything in the colour of the arrows
    // The outermost group places the diagram in the picture
    const placed = root.querySelector(':scope > g') as SVGGElement;
    const toDiagram = (placed.getScreenCTM() as DOMMatrix).inverse();
    const arrows = Array.from(
      root.querySelectorAll<SVGGraphicsElement>('path, polygon, line')
    )
      .filter((e) =>
        ['fill', 'stroke'].some(
          (name) =>
            e.closest(`[${name}]`)?.getAttribute(name)?.toUpperCase() ===
            '#8A93A6'
        )
      )
      .map((e) => {
        const box = e.getBBox();
        const matrix = toDiagram.multiply(e.getScreenCTM() as DOMMatrix);
        const corners = [
          [box.x, box.y],
          [box.x + box.width, box.y],
          [box.x, box.y + box.height],
          [box.x + box.width, box.y + box.height],
        ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
        const xs = corners.map((p) => p.x);
        const ys = corners.map((p) => p.y);
        return {
          left: Math.min(...xs),
          right: Math.max(...xs),
          top: Math.min(...ys),
          bottom: Math.max(...ys),
        };
      });
    holder.remove();
    return { rects, circles, texts, arrows };
  }, source);
  return { source, ...content };
};

/** The outer rectangle of the frame of the class at the position. */
const frame = (picture: Awaited<ReturnType<typeof exportSvg>>, [x]: Point) =>
  picture.rects.find((r) => r.x === x - halfWidth && r.width === 2 * halfWidth);

type Picture = Awaited<ReturnType<typeof exportSvg>>;
type Rect = Picture['rects'][number];

/** The height of the title bar: from the inside of the frame to the body. */
const headerOf = (picture: Picture, [x, y]: Point) => {
  const top = (frame(picture, [x, y]) as Rect).y + 2;
  const body = picture.rects.find(
    (r) => r.x === x - 80 && r.fill === '#FFFFFF'
  ) as Rect;
  return body.y - top;
};

/** Renders the SVG over the app, where its font is loaded. */
const picture = async (page: Page, source: string, name: string) => {
  await page.evaluate((source) => {
    const holder = document.createElement('div');
    holder.id = 'picture';
    holder.style.cssText =
      'position:fixed;left:0;top:0;z-index:9999;background:#fff';
    holder.innerHTML = source.slice(source.indexOf('<svg'));
    document.body.appendChild(holder);
  }, source);
  keep(name, await page.locator('#picture').screenshot());
  await page.evaluate(() => document.getElementById('picture')?.remove());
};

test('the Table theme draws classes as tables, which are edited, dragged, saved and exported', async ({
  page,
  seed,
  storedDiagram,
}) => {
  test.setTimeout(120_000);
  await watchCanvas(page);
  await seed([localEntry('seeded', 'Library')], { seeded: library() });
  const graph = async () =>
    (await storedDiagram())?.graph as unknown as {
      rdf: { classTables?: boolean };
      nodes: {
        caption: string;
        position: { x: number; y: number };
        properties: Record<string, string>;
      }[];
      relationships: unknown[];
      style: Record<string, unknown>;
    };
  const tables = async () => (await graph())?.rdf.classTables;

  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Theme', exact: true }).click();
  await expect(card(page, 'Table')).toBeVisible();
  await expect(
    panel(page).locator('div[style*="font-weight: bold"]').last()
  ).toHaveText('Table');
  await card(page, 'Table').scrollIntoViewIfNeeded();
  keep('card.png', await card(page, 'Table').screenshot());
  const before = await graph();

  // Choosing it is one step of undo, and changes no node or arrow
  await card(page, 'Table').click();
  await expect.poll(tables).toBe(true);
  expect((await graph()).nodes).toEqual(before.nodes);
  expect((await graph()).relationships).toEqual(before.relationships);
  await undo(page).click();
  await expect.poll(tables).toBeUndefined();
  expect((await graph()).style).toEqual(before.style);
  await card(page, 'Table').click();
  await expect.poll(tables).toBe(true);
  await expect(
    page.getByRole('group', { name: 'Layers' }).locator('svg rect')
  ).toHaveCount(1);

  // Height by the number of properties, and a square without any
  let svg = await exportSvg(page);
  // A class with three properties and one without are equal squares, each with
  // a title bar of the same height and the name at its left
  for (const [at, name] of [
    [book, 'Book'],
    [author, 'Author'],
  ] as const) {
    expect(frame(svg, at)).toMatchObject({
      height: 2 * halfWidth,
      fill: '#7B93C7',
    });
    expect(headerOf(svg, at)).toBe(headerHeight);
    expect(svg.texts.find((t) => t.text === name)?.x).toBeCloseTo(
      at[0] - 80 + padding,
      1
    );
  }
  expect(svg.rects.map((r) => r.fill)).toEqual(
    expect.arrayContaining(['#E8EEF9', '#FFFFFF', '#7B93C7'])
  );
  expect(svg.circles.map(({ x, y }) => [x, y])).toEqual([dune]);
  // Only the line that is too long shrinks
  const size = (text: string) => svg.texts.find((t) => t.text === text)?.size;
  expect([size('title'), size('xsd:string'), size('isbn')]).toEqual([
    16, 16, 16,
  ]);
  expect(size('originalPublicationDate')).toBeLessThan(16);
  expect(size('xsd:dateTimeStamp')).toBe(size('originalPublicationDate'));
  // The arrow between the two classes starts and ends 4 outside their sides
  const between = svg.arrows.filter(
    (a) =>
      a.top > book[1] - 20 && a.bottom < book[1] + 20 && a.right - a.left > 1
  );
  expect(Math.min(...between.map((a) => a.left))).toBeCloseTo(
    book[0] + halfWidth + 4,
    0
  );
  expect(Math.max(...between.map((a) => a.right))).toBeCloseTo(
    author[0] - halfWidth - 4,
    0
  );

  // A click near a corner selects the class, although it is outside the circle
  // of this width. A click above its top does not
  await click(page, [book[0] + 75, book[1] - halfWidth + 7]);
  await expect(label(page)).toHaveValue('Book');
  await nothing(page);
  await click(page, [book[0], book[1] - halfWidth - 14]);
  await expect(label(page)).toHaveCount(0);

  // The name, a property name and an empty range are typed where they are
  const headerAt: Point = [book[0] - 40, book[1] - 80 + headerHeight / 2];
  const { x, y } = await onPage(page, headerAt);
  await page.mouse.dblclick(x, y);
  // The fields on the canvas, unlike those of the panel, are placed absolutely
  const name = page.locator('textarea[style*="position: absolute"]');
  await expect(name).toHaveValue('Book');
  await name.fill('');
  await name.pressSequentially('Novel');
  await expect(name).toHaveValue('Novel');
  // A name and a range for each of the three rows, in their order
  const fields = page.locator('input[style*="position: absolute"]');
  await expect(fields).toHaveCount(6);
  await expect(fields.nth(5)).toHaveValue('');
  await fields.nth(5).click();
  await page.keyboard.type('xsd:long');
  await fields.nth(0).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('heading');
  keep('editing.png', await page.screenshot());
  await page.keyboard.press('Escape');
  await expect(name).toHaveCount(0);
  await expect
    .poll(async () => (await graph()).nodes[0])
    .toMatchObject({ caption: 'Novel' });
  expect(Object.entries((await graph()).nodes[0].properties)).toEqual([
    ['heading', 'xsd:string'],
    ['originalPublicationDate', 'xsd:dateTimeStamp'],
    ['isbn', 'xsd:long'],
  ]);

  // With four properties the class is still square, with five it is higher
  await nothing(page);
  await click(page, headerAt);
  for (const [number, property] of [
    [4, 'pages'],
    [5, 'edition'],
  ] as const) {
    await panel(page)
      .getByRole('button', { name: /Add Datatype property/i })
      .click();
    const field = panel(page).getByRole('textbox', {
      name: `Name, property ${number}`,
    });
    await field.fill(property);
    await field.press('Enter');
    await expect
      .poll(async () => (await graph()).nodes[0].properties)
      .toHaveProperty(property);
    svg = await exportSvg(page);
    expect(frame(svg, book)?.height).toBe(tableHeight(number));
    expect(headerOf(svg, book)).toBe(headerHeight);
  }
  expect(tableHeight(5)).toBe(4 + headerHeight + 5 * rowHeight);
  await nothing(page);

  // Twice the radius: twice the width, the height and the text
  const sizeOf = (picture: Picture) => (text: string) =>
    picture.texts.find((t) => t.text === text)?.size ?? 0;
  const setRadius = async (radius: number) => {
    await panel(page)
      .getByRole('button', { name: 'Customize', exact: true })
      .click();
    await panel(page)
      .locator('tr')
      .filter({ has: page.getByText('radius:', { exact: true }) })
      .locator('input')
      .fill(String(radius));
    await expect.poll(async () => (await graph()).style['radius']).toBe(radius);
  };
  const standard = svg;
  await setRadius(160);
  svg = await exportSvg(page);
  for (const at of [book, author]) {
    const before = frame(standard, at) as Rect;
    const after = svg.rects.find(
      (r) => r.x === at[0] - 162 && r.width === 324
    ) as Rect;
    expect(after.width - 4).toBe(2 * (before.width - 4));
    expect(after.height - 4).toBe(2 * (before.height - 4));
  }
  // Text is measured anew at each size, so a shrunk line is twice within 2 %
  for (const text of [
    'Novel',
    'Author',
    'heading',
    'xsd:string',
    'pages',
    'originalPublicationDate',
  ]) {
    const ratio = sizeOf(svg)(text) / sizeOf(standard)(text);
    expect(Math.abs(ratio - 2), text).toBeLessThan(0.04);
  }
  keep('export-radius-160.svg', svg.source);
  await picture(page, svg.source, 'export-radius-160.png');

  // At this size too, the fields lie on the texts and are typed in
  const top = book[1] - (tableHeight(5) - 4);
  const at = await onPage(page, [book[0] - 80, top + headerHeight]);
  await page.mouse.dblclick(at.x, at.y);
  await expect(name).toHaveValue('Novel');
  const [scale] = await page.evaluate(
    () => (window as unknown as { view: number[] }).view
  );
  const corner = await onPage(page, [book[0] - 160 + 2 * padding, top]);
  const nameBox = await name.boundingBox();
  expect(Math.abs((nameBox?.x ?? 0) - corner.x)).toBeLessThan(2);
  expect(Math.abs((nameBox?.y ?? 0) - corner.y)).toBeLessThan(2);
  expect(nameBox?.height).toBeCloseTo(2 * headerHeight * scale, 0);
  await expect(name).toHaveCSS('font-size', '40px');
  await expect(fields.nth(0)).toHaveCSS('font-size', '32px');
  const keyBox = await fields.nth(0).boundingBox();
  expect(Math.abs((keyBox?.x ?? 0) - corner.x)).toBeLessThan(2);
  expect(keyBox?.y).toBeCloseTo(corner.y + 2 * headerHeight * scale, 0);
  await name.fill('Story');
  await fields.nth(0).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('subject');
  keep('editing-radius-160.png', await page.locator('canvas').screenshot());
  await page.keyboard.press('Escape');
  await expect(name).toHaveCount(0);
  await expect
    .poll(async () => (await graph()).nodes[0])
    .toMatchObject({ caption: 'Story' });
  expect(Object.keys((await graph()).nodes[0].properties)[0]).toBe('subject');
  await nothing(page);

  // Half the radius keeps the proportions too
  await setRadius(40);
  svg = await exportSvg(page);
  expect(svg.rects.filter((r) => r.width === 84).map((r) => r.height)).toEqual([
    (tableHeight(5) - 4) / 2 + 4,
    84,
  ]);
  expect(sizeOf(svg)('pages')).toBe(sizeOf(standard)('pages') / 2);
  keep('export-radius-40.svg', svg.source);
  await picture(page, svg.source, 'export-radius-40.png');
  await setRadius(80);

  // Drag the table by its lower part, outside the circle of its width
  const was = (await graph()).nodes[0].position;
  const grab = await onPage(page, [book[0] + 50, book[1] + 55]);
  const drop = await onPage(page, [book[0] + 90, book[1] + 20]);
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => (await graph()).nodes[0].position.x)
    .toBeGreaterThan(was.x + 25);
  expect((await graph()).nodes[0].position.y).toBeLessThan(was.y - 20);
  await undo(page).click();
  await expect.poll(async () => (await graph()).nodes[0].position).toEqual(was);

  // Dragged almost level with the other class, it snaps, and the guide is drawn
  const start = await onPage(page, [book[0] + 50, book[1] + 55]);
  const level = await onPage(page, [book[0] + 50, book[1] + 58]);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 60, { steps: 6 });
  await page.mouse.move(level.x, level.y, { steps: 12 });
  keep('guides.png', await page.locator('canvas').screenshot());
  await page.mouse.up();
  await expect
    .poll(async () => (await graph()).nodes[0].position.y)
    .toBe(book[1]);

  // Reload keeps the tables
  await expect(savedStatus(page)).toBeVisible();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  expect(await tables()).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { words: string[] }).words)
    )
    .toContain('subject');
  await nothing(page);
  keep('canvas.png', await page.locator('canvas').screenshot());

  // SVG and PNG
  svg = await exportSvg(page);
  expect(frame(svg, book)?.height).toBe(tableHeight(5));
  expect(svg.texts.map((t) => t.text)).toEqual(
    expect.arrayContaining([
      'Story',
      'subject',
      'xsd:long',
      'edition',
      'Author',
    ])
  );
  keep('export.svg', svg.source);
  await picture(page, svg.source, 'export-svg.png');
  await openExport(page, 'PNG');
  await expect(dialog(page).locator('img')).toHaveCount(3);
  const png = await dialog(page)
    .locator('img')
    .nth(1)
    .evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.drawImage(img, 0, 0);
      // The header colour fills much of a table
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let header = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 232 && data[i + 1] === 238 && data[i + 2] === 249) {
          header++;
        }
      }
      // White behind, since the preview is transparent around the drawing
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      return { url: canvas.toDataURL('image/png'), header };
    });
  keep('export.png', Buffer.from(png.url.split(',')[1], 'base64'));
  expect(png.header).toBeGreaterThan(20000);
  await close(page);

  // Another theme gives circles back, and changes nothing else
  const withTables = await graph();
  await panel(page).getByRole('button', { name: 'Theme', exact: true }).click();
  await card(page, 'Chunky').click();
  await expect.poll(tables).toBeUndefined();
  expect((await graph()).nodes).toEqual(withTables.nodes);
  expect((await graph()).relationships).toEqual(withTables.relationships);
  svg = await exportSvg(page);
  expect(svg.rects.filter((r) => r.width === 2 * halfWidth)).toEqual([]);
  for (const at of [book, author, dune]) {
    expect(svg.circles.map(({ x, y }) => [x, y])).toContainEqual(at);
  }
});

test('comments and rdfs links are rows of a class, cut and wrapped on the drawing only', async ({
  page,
  seed,
  storedDiagram,
}) => {
  test.setTimeout(120_000);
  await watchCanvas(page);
  const jaguar: Point = [0, -80];
  await seed([localEntry('seeded', 'Library')], {
    seeded: rdfDiagram(
      [
        node('n0', 'Jaguar', 'ontology', jaguar, { habitat: 'xsd:string' }),
        node('n1', 'Author', 'ontology', [300, -80]),
        node('n2', 'Prey', 'ontology', [0, 260]),
      ],
      [arrow('r0', 'n2', 'n0', 'eats')]
    ),
  });
  const properties = async () =>
    (await storedDiagram())?.graph.nodes[0].properties ?? {};
  const words = () =>
    page.evaluate(() => (window as unknown as { words: string[] }).words);
  const field = (name: string) =>
    panel(page).getByRole('textbox', { name, exact: true });
  const nothingHere = () => click(page, [220, 150]);

  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Theme', exact: true }).click();
  await card(page, 'Table').click();
  let svg = await exportSvg(page);
  expect(frame(svg, jaguar)?.height).toBe(2 * halfWidth);

  // A comment of 15 words with a line break and a language, and two links
  const first = 'Jaguaren är det största kattdjuret';
  const second = 'i Amerika och lever nära vatten i regnskogen';
  const iri =
    'https://example.org/species/panthera-onca/distribution-in-south-america';
  await click(page, [0, -80 - 60]);
  await panel(page)
    .getByRole('button', { name: 'Add Comment', exact: true })
    .click();
  await field('Comment 1').fill(first);
  await field('Comment 1').press('Enter');
  await field('Comment 1').pressSequentially(second);
  await field('Language of comment 1').fill('sv');
  await field('Language of comment 1').press('Enter');
  for (const [name, value] of [
    ['seeAlso', iri],
    ['isDefinedBy', 'ex:zoo'],
  ]) {
    await panel(page)
      .getByRole('listbox', { name: 'Add rdfs', exact: true })
      .click();
    await page.getByRole('option', { name, exact: true }).click();
    await field(name).fill(value);
    await field(name).press('Enter');
  }
  const stored = {
    habitat: 'xsd:string',
    'rdfs:comment': `"${first}\n${second}"@sv`,
    'rdfs:seeAlso': iri,
    'rdfs:isDefinedBy': 'ex:zoo',
  };
  await expect.poll(properties).toEqual(stored);
  // The panel keeps the whole text
  await expect(field('Comment 1')).toHaveValue(`${first}\n${second}`);
  await nothingHere();

  /** The lines of the class from top to bottom, and its frame. */
  const rowsOf = (picture: Picture, radius = 80) => {
    const box = picture.rects.find(
      (r) => r.x === -radius - 2 && r.width === 2 * radius + 4
    ) as Rect;
    const texts = picture.texts
      .filter((t) => t.ofNode.includes('Jaguar'))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    return { box, texts, lines: texts.map((t) => t.text) };
  };
  svg = await exportSvg(page);
  const drawn = rowsOf(svg);
  const { lines, box } = drawn;
  const at = (text: string) => lines.indexOf(text);
  expect(lines[0]).toBe('Jaguar');
  expect(at('comment')).toBe(1);
  // Ten words, the line break kept, then "…" inside the quotation mark
  const commentLines = lines.slice(2, at('seeAlso'));
  expect(commentLines.join(' ')).toBe(
    `"${first} i Amerika och lever nära …"@sv`
  );
  expect(commentLines.some((line) => line.endsWith('kattdjuret'))).toBe(true);
  expect(commentLines.some((line) => line.startsWith('i Amerika'))).toBe(true);
  const iriLines = lines.slice(at('seeAlso') + 1, at('isDefinedBy'));
  expect(iriLines.length).toBeGreaterThan(1);
  expect(iriLines.join('')).toBe(iri);
  expect(lines.slice(at('isDefinedBy'))).toEqual([
    'isDefinedBy',
    'ex:zoo',
    'habitat',
    'xsd:string',
  ]);
  // Every line lies within the class, at the font size of the rows
  for (const text of drawn.texts.slice(1)) {
    expect(text.size, text.text).toBe(16);
    expect(text.left, text.text).toBeGreaterThanOrEqual(-80);
    expect(text.right, text.text).toBeLessThanOrEqual(80);
  }
  expect(box.width).toBe(2 * halfWidth);
  expect(box.height).toBeGreaterThan(2 * box.width);
  keep('rdfs.svg', svg.source);
  await picture(page, svg.source, 'rdfs-export-svg.png');
  keep('rdfs-canvas.png', await page.locator('canvas').screenshot());

  // The arrow ends at the margin from the lower edge of the higher class, and a
  // click far below the square selects it
  const bottom = jaguar[1] + box.height / 2;
  expect(Math.min(...svg.arrows.map((a) => a.top))).toBeCloseTo(bottom + 4, 0);
  await click(page, [60, bottom - 8]);
  await expect(label(page)).toHaveValue('Jaguar');
  await nothingHere();
  await expect(label(page)).toHaveCount(0);

  // Turtle has the whole comment
  await openExport(page, 'Turtle');
  const turtle = await dialog(page)
    .getByRole('textbox', { name: 'Turtle' })
    .inputValue();
  await close(page);
  expect(turtle).toMatch(new RegExp(`${first}(\\\\n|\\n)${second}"{1,3}@sv`));
  expect(turtle).toContain(`<${iri}>`);

  // Twice the radius: the same lines at twice the size
  const setRadius = async (radius: number) => {
    await panel(page)
      .getByRole('button', { name: 'Customize', exact: true })
      .click();
    await panel(page)
      .locator('tr')
      .filter({ has: page.getByText('radius:', { exact: true }) })
      .locator('input')
      .fill(String(radius));
    await expect
      .poll(async () => (await storedDiagram())?.graph.style['radius'])
      .toBe(radius);
  };
  await setRadius(160);
  const large = rowsOf(await exportSvg(page), 160);
  expect(large.lines).toEqual(lines);
  expect(large.box.height - 4).toBe(2 * (box.height - 4));
  await setRadius(80);
  await expect(savedStatus(page)).toBeVisible();

  // After a reload with a font that comes late, the rows are wrapped anew, with
  // the same lines, the same content and no step to undo
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  let requested = 0;
  await page.route('**/fonts/**/*.woff2', async (route) => {
    requested++;
    await held;
    await route.fallback();
  });
  await page.reload({ waitUntil: 'commit' });
  await expect.poll(words).toContain('seeAlso');
  const early = await words();
  expect(requested).toBeGreaterThan(0);
  release();
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(async () => (await words()).length)
    .toBeGreaterThan(early.length);
  await expect(savedStatus(page)).toBeVisible();
  // What is drawn once the font is there has all the lines of the export
  const late = (await words()).slice(early.length);
  expect(late).toEqual(expect.arrayContaining(lines));
  await expect(undo(page)).toBeDisabled();
  expect(await properties()).toEqual(stored);
  svg = await exportSvg(page);
  expect(rowsOf(svg).lines).toEqual(lines);
  // A datatype property is edited on its row, below the rdfs rows, which stay
  await nothingHere();
  const top = jaguar[1] - box.height / 2;
  const header = await onPage(page, [-40, top + 2 + headerHeight / 2]);
  await page.evaluate(
    () => ((window as unknown as { words: string[] }).words = [])
  );
  await page.mouse.dblclick(header.x, header.y);
  const fields = page.locator('input[style*="position: absolute"]');
  await expect(fields).toHaveCount(2);
  await expect(fields.nth(0)).toHaveValue('habitat');
  // In the last drawing, which begins with the arrow, the rows of the fields are
  // left out and the rdfs rows are not
  const lastDrawn = async () => {
    const all = await words();
    return all.slice(all.lastIndexOf('eats'));
  };
  await expect.poll(lastDrawn).not.toContain('habitat');
  expect(await lastDrawn()).toEqual(
    expect.arrayContaining(lines.slice(at('comment'), at('habitat')))
  );
  const row = await onPage(page, [-80 + padding, bottom - 2 - rowHeight]);
  const fieldBox = await fields.nth(0).boundingBox();
  expect(Math.abs((fieldBox?.x ?? 0) - row.x)).toBeLessThan(2);
  expect(Math.abs((fieldBox?.y ?? 0) - row.y)).toBeLessThan(2);
  await fields.nth(0).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('range');
  keep('rdfs-editing.png', await page.locator('canvas').screenshot());
  await page.keyboard.press('Escape');
  await expect(fields).toHaveCount(0);
  await expect.poll(properties).toEqual({
    'rdfs:comment': stored['rdfs:comment'],
    'rdfs:seeAlso': iri,
    'rdfs:isDefinedBy': 'ex:zoo',
    range: 'xsd:string',
  });
});

test('Add class does not cover a high table', async ({
  page,
  seed,
  storedDiagram,
}) => {
  const rows = 14;
  const properties = Object.fromEntries(
    Array.from({ length: rows }, (_, i) => [`field${i}`, 'xsd:string'])
  );
  const diagram = rdfDiagram(
    [node('n0', 'Wide', 'ontology', [0, 0], properties)],
    [],
    { classTables: true }
  );
  diagram.graph.style = {
    radius: 80,
    'border-width': 2,
    'caption-font-size': 20,
    'property-font-size': 16,
  };
  await seed([localEntry('seeded', 'Library')], { seeded: diagram });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Add class' }).click();
  const positions = async () =>
    (await storedDiagram())?.graph.nodes.map(({ position }) => position) ?? [];
  await expect.poll(async () => (await positions()).length).toBe(2);
  const [old, added] = await positions();
  const clearX = Math.abs(added.x - old.x) >= 2 * halfWidth;
  const clearY = Math.abs(added.y - old.y) >= halfWidth + tableHeight(rows) / 2;
  expect(clearX || clearY, JSON.stringify({ old, added })).toBe(true);
});

test('an individual has the size of its class, and a pinned table has its marker at the corner', async ({
  page,
  seed,
}) => {
  await watchCanvas(page);
  const radius = 60;
  const diagram = rdfDiagram(
    [
      {
        // Four rows fit in the square at any size
        ...node('n0', 'Author', 'ontology', [-130, 0], {
          a: '',
          b: '',
          c: '',
          d: '',
        }),
        style: { radius },
      },
      node('n1', 'Tom', 'assets', [130, 0]),
    ],
    [arrow('r0', 'n1', 'n0', 'rdf:type')],
    { classTables: true }
  );
  // The fonts of the theme, so that four rows fit
  diagram.graph.style = {
    'caption-font-size': 20,
    'property-font-size': 16,
  };
  await seed([localEntry('seeded', 'Library')], { seeded: diagram });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();

  // The default border is 4 wide
  const svg = await exportSvg(page);
  const border = 4;
  const frameWidth = 2 * (radius + border);
  expect(svg.rects.filter((r) => r.width === frameWidth)).toHaveLength(1);
  expect(svg.circles.map((c) => c.r)).toEqual([radius + border / 2]);

  await page.getByRole('button', { name: 'View', exact: true }).click();
  const unpinAll = page.getByRole('button', { name: 'Unpin all' });
  await expect(unpinAll).toBeDisabled();
  // The layout moves the nodes, so the place is read after it has come to rest
  await page.waitForTimeout(3000);
  // The centre of the square, from where its name is drawn: at this radius the
  // padding is 8.4 and the header 30
  const centreOfAuthor = async (): Promise<Point> => {
    const [x, y] = await placeOfAuthor(page);
    return [x + radius - 8.4, y + radius - 15];
  };
  const grab = await centreOfAuthor();
  const from = await onPage(page, grab);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y - 60, { steps: 12 });
  await page.mouse.up();
  await expect(unpinAll).toBeEnabled();
  await page.waitForTimeout(3000);
  // The middle of the rounded corner, beyond the circle of the same width
  const [x, y] = await centreOfAuthor();
  const toCorner = radius + border - (1 - Math.SQRT1_2) * 4.8;
  const marker = await onPage(page, [x + toCorner, y - toCorner]);
  await page.mouse.move(marker.x + 4, marker.y - 4);
  await expect(page.locator('canvas')).toHaveAttribute('title', 'Unpin');
  await page.mouse.down();
  await page.mouse.up();
  await expect(unpinAll).toBeDisabled();

  // Properties beyond what the square holds make the class higher, and the
  // layout follows
  await page.waitForTimeout(3000);
  const [beforeX] = await centreOfAuthor();
  await page.waitForTimeout(1000);
  const [restX, restY] = await centreOfAuthor();
  expect(Math.abs(restX - beforeX)).toBeLessThan(1);
  await click(page, [restX, restY]);
  for (const number of [5, 6, 7, 8]) {
    await panel(page)
      .getByRole('button', { name: /Add Datatype property/i })
      .click();
    const field = panel(page).getByRole('textbox', {
      name: `Name, property ${number}`,
    });
    await field.fill(`p${number}`);
    await field.press('Enter');
  }
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { words: string[] }).words)
    )
    .toContain('p8');
  await page.waitForTimeout(3000);
  const [afterX] = await centreOfAuthor();
  expect(Math.abs(afterX - beforeX)).toBeGreaterThan(3);
});

test('an LPG diagram has no Table card', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(savedStatus(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Theme', exact: true }).click();
  await expect(card(page, 'Chunky')).toBeVisible();
  await expect(panel(page).getByText('Table', { exact: true })).toHaveCount(0);
  await card(page, 'Chunky').click();
  await expect(savedStatus(page)).toBeVisible();
  expect((await storedDiagram())?.graph).not.toHaveProperty('rdf');
});
