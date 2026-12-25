import type { Page } from '@playwright/test';
import {
  clickCanvas,
  dialog,
  dragCanvas,
  expect,
  menuItem,
  openMenu,
  savedStatus,
  test,
} from './fixtures';

interface RdfGraph {
  notation: string;
  rdf: { objectProperties: Record<string, unknown>[] };
  nodes: {
    id: string;
    position: { x: number; y: number };
    caption: string;
    layer: string;
  }[];
  relationships: { fromId: string; toId: string; type: string }[];
}

const inspector = (page: Page) => page.locator('aside');
const labelField = (page: Page) =>
  inspector(page).getByRole('textbox', { name: 'Label 1', exact: true });
const panelPredicate = (page: Page) =>
  inspector(page).getByRole('combobox', { name: 'Predicate', exact: true });
const quickPick = (page: Page) =>
  page.getByPlaceholder('Search or type a name');
const counters = (page: Page) =>
  inspector(page).locator('a.label').allTextContents();

test('the user draws an ontology and an individual and edits them in the panel', async ({
  page,
  storedDiagram,
}) => {
  const graph = async () =>
    (await storedDiagram())?.graph as unknown as RdfGraph;
  const arrows = async () =>
    (await graph())?.relationships.map(({ fromId, toId, type }) => [
      fromId,
      toId,
      type,
    ]);
  const layers = async () => (await graph())?.nodes.map(({ layer }) => layer);
  // Waits until the arrows are saved, then gives the node positions
  const positions = async (arrowCount: number) => {
    await expect.poll(async () => (await arrows())?.length).toBe(arrowCount);
    return (await graph()).nodes.map(({ position }) => position);
  };
  const click = (at: { x: number; y: number }) => clickCanvas(page, at.x, at.y);
  const middle = (
    a: { x: number; y: number },
    b: { x: number; y: number }
  ) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const nothing = () => clickCanvas(page, 250, 200);

  await page.goto('/');
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await openMenu(page);
  await menuItem(page, 'New…').click();
  await dialog(page).getByLabel('RDF – ontology and assets').check();
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(
    page.getByTitle('Notation of this diagram. It cannot be changed.')
  ).toHaveText('RDF');
  await expect.poll(async () => (await graph())?.notation).toBe('RDF');

  // The first individual makes way for the classes of this test
  await expect.poll(layers).toEqual(['assets']);
  await click({ x: 0, y: 0 });
  await page.keyboard.press('Delete');
  await expect.poll(layers).toEqual([]);
  await page.getByRole('radio', { name: 'Make Ontology active' }).check();

  // A class, and a subclass of it chosen with the keyboard
  await inspector(page).getByRole('button', { name: 'Add class' }).click();
  await expect.poll(layers).toEqual(['ontology']);
  await dragCanvas(page, [59, 0], [250, 0]);
  await expect(quickPick(page)).toBeFocused();
  await expect(
    page.getByRole('option', { name: 'rdfs:subClassOf' })
  ).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect.poll(arrows).toEqual([['n0', 'n1', 'rdfs:subClassOf']]);

  // A third class; cancelling keeps the arrow without a predicate
  await dragCanvas(page, [0, 59], [0, 200]);
  await expect(quickPick(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(quickPick(page)).toHaveCount(0);
  let [n0, n1, n2] = await positions(2);
  expect((await arrows())?.[1]).toEqual(['n0', 'n2', '']);

  // Captions, then the predicate is set in the panel
  for (const [at, caption] of [
    [n0, 'Person'],
    [n1, 'Company'],
    [n2, 'City'],
  ] as const) {
    await nothing();
    await click(at);
    await expect(
      inspector(page).getByText('Class', { exact: true })
    ).toBeVisible();
    await labelField(page).fill(caption);
  }
  await nothing();
  await click(middle(n0, n2));
  await expect(panelPredicate(page)).toHaveAttribute(
    'placeholder',
    'No predicate'
  );
  await expect(inspector(page).getByText('Type', { exact: true })).toHaveCount(
    0
  );
  await panelPredicate(page).fill('livesIn');
  await panelPredicate(page).press('Enter');
  await expect.poll(async () => (await arrows())?.[1][2]).toBe('livesIn');

  // Two existing classes are connected with a new object property
  const toward = {
    x: n2.x + (59 * (n1.x - n2.x)) / Math.hypot(n1.x - n2.x, n1.y - n2.y),
    y: n2.y + (59 * (n1.y - n2.y)) / Math.hypot(n1.x - n2.x, n1.y - n2.y),
  };
  await nothing();
  await dragCanvas(page, [toward.x, toward.y], [n1.x, n1.y]);
  await quickPick(page).fill('worksAt');
  await quickPick(page).press('Enter');
  await expect
    .poll(async () => (await arrows())?.[2])
    .toEqual(['n2', 'n1', 'worksAt']);

  // Object property settings: one change, one undo step, and the panel redraws
  [n0, n1, n2] = await positions(3);
  await nothing();
  await click(middle(n2, n1));
  const settings = async () => (await graph()).rdf.objectProperties;
  const functional = inspector(page).getByRole('checkbox', {
    name: 'Functional',
  });
  const undo = page.locator('button:has(.undo.icon)').first();
  const redo = page.locator('button:has(.redo.icon)');
  await functional.check();
  await expect(functional).toBeChecked();
  await expect.poll(settings).toMatchObject([{ functional: true }]);
  await undo.click();
  await expect.poll(settings).toEqual([]);
  await redo.click();
  await expect.poll(settings).toMatchObject([{ functional: true }]);

  // "Subproperty of" and "Inverse of" refuse the property itself
  await click(middle(n2, n1));
  for (const label of ['Subproperty of', 'Inverse of']) {
    const box = inspector(page).getByRole('combobox', { name: label });
    for (const itself of ['worksAt', 'http://example.org/worksAt']) {
      await box.fill(itself);
      await box.press('Enter');
      await expect(
        inspector(page).getByText('Choose another property.')
      ).toBeVisible();
      await box.press('Escape');
    }
    await box.fill('livesIn');
    await box.press('Enter');
    await expect(box).toHaveValue('livesIn');
  }
  await expect
    .poll(settings)
    .toMatchObject([{ subPropertyOf: 'livesIn', inverseOf: 'livesIn' }]);
  await inspector(page)
    .getByRole('button', { name: 'Clear Inverse of' })
    .click();
  await expect
    .poll(settings)
    .toMatchObject([{ subPropertyOf: 'livesIn', inverseOf: '' }]);

  // No free text, and no reserved name, becomes a predicate
  await panelPredicate(page).fill('rdfs:label');
  await panelPredicate(page).press('Enter');
  await expect(inspector(page).getByText('cannot be used')).toBeVisible();
  await panelPredicate(page).fill('halfTyped');
  await nothing();
  await click(middle(n2, n1));
  await expect(panelPredicate(page)).toHaveValue('worksAt');
  expect((await arrows())?.[2][2]).toBe('worksAt');

  // An individual dragged out of a class gets its type without a quick-pick
  await nothing();
  await page.getByRole('radio', { name: 'Make Assets active' }).check();
  await nothing();
  await expect(
    inspector(page).getByRole('button', { name: 'Add individual' })
  ).toBeVisible();
  await dragCanvas(page, [n0.x - 59, n0.y], [n0.x - 250, n0.y]);
  await expect
    .poll(async () => (await arrows())?.[3])
    .toEqual(['n3', 'n0', 'rdf:type']);
  await expect(quickPick(page)).toHaveCount(0);

  // Its types are added and removed in the panel
  const n3 = (await positions(4))[3];
  await nothing();
  await click(n3);
  await expect(
    inspector(page).getByText('Individual', { exact: true })
  ).toBeVisible();
  const remove = (name: string) =>
    inspector(page).getByRole('button', {
      name: `Remove type ${name} (:${name})`,
    });
  await expect(remove('Person')).toBeVisible();
  await inspector(page).getByRole('combobox', { name: 'Add type' }).click();
  await page.getByRole('option', { name: 'City' }).click();
  await expect(remove('City')).toBeVisible();
  await expect.poll(async () => (await arrows())?.length).toBe(5);
  await remove('City').click();
  await expect(remove('City')).toHaveCount(0);
  await expect.poll(async () => (await arrows())?.length).toBe(4);

  // Reload: the same content
  await expect
    .poll(layers)
    .toEqual(['ontology', 'ontology', 'ontology', 'assets']);
  const before = await graph();
  await page.reload();
  await expect(savedStatus(page)).toBeVisible();
  expect(await graph()).toEqual(before);

  // Each layer hidden: the panel counts what is shown
  await expect
    .poll(() => counters(page))
    .toEqual(['classes:3', 'individuals:1', 'arrows:4']);
  await page.getByRole('checkbox', { name: 'Show Ontology' }).uncheck();
  await expect.poll(() => counters(page)).toEqual(['individuals:1']);
  // A diagram that opens is centered on what it holds
  const centre = (key: 'x' | 'y') => {
    const values = before.nodes.map(({ position }) => position[key]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  await click({ x: n3.x - centre('x'), y: n3.y - centre('y') });
  await expect(remove('Person')).toBeVisible();
  await expect(
    inspector(page).getByText('Labels', { exact: true })
  ).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Show Ontology' }).check();
  await page.getByRole('checkbox', { name: 'Show Assets' }).uncheck();
  await nothing();
  await expect.poll(() => counters(page)).toEqual(['classes:3', 'arrows:3']);
  expect(await graph()).toEqual(before);
});
