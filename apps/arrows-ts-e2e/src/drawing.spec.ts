import {
  clickCanvas,
  dialog,
  dragCanvas,
  expect,
  localEntry,
  menuItem,
  openMenu,
  test,
  twoNodes,
} from './fixtures';

test('a new user gets a stored RDF diagram, creates an LPG diagram and draws in it', async ({
  page,
  storedDiagram,
}) => {
  const count = async () => {
    const diagram = await storedDiagram();
    return [diagram?.graph.nodes.length, diagram?.graph.relationships.length];
  };

  await page.goto('/');
  await expect(dialog(page)).toContainText('Getting started');
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(count).toEqual([1, 0]);
  expect((await storedDiagram())?.graph).toMatchObject({
    notation: 'RDF',
    nodes: [{ layer: 'assets' }],
  });

  const firstUrl = page.url();
  await openMenu(page);
  await menuItem(page, 'New…').click();
  await dialog(page).getByLabel('LPG – labelled property graph').check();
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(page).not.toHaveURL(firstUrl);
  await expect.poll(count).toEqual([1, 0]);
  expect((await storedDiagram())?.graph).not.toHaveProperty('notation');

  await dragCanvas(page, [59, 0], [220, 0]);
  await expect.poll(count).toEqual([2, 1]);

  await clickCanvas(page, 0, 200);
  await page.getByRole('button', { name: 'Add Node' }).click();
  await expect.poll(count).toEqual([3, 1]);
});

test('the user edits, moves, undoes, redoes and deletes', async ({
  page,
  seed,
  storedDiagram,
}) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(page.getByText('Seeded', { exact: true }).first()).toBeVisible();

  const firstNode = async () =>
    (await storedDiagram())?.graph.nodes.find((node) => node.id === 'n0');
  const relationships = async () => (await storedDiagram())?.graph.relationships;
  const inspector = page.locator('aside');
  const field = (label: string) =>
    inspector
      .locator('.field')
      .filter({ has: page.locator(`> label:text-is("${label}")`) });

  await dragCanvas(page, [-91, 0], [150, 0]);
  await expect
    .poll(relationships)
    .toEqual([expect.objectContaining({ fromId: 'n0', toId: 'n1' })]);

  // Relationship type
  await clickCanvas(page, 0, 0);
  await field('Type').locator('input').fill('LEADS_TO');
  await expect
    .poll(relationships)
    .toEqual([expect.objectContaining({ type: 'LEADS_TO' })]);

  // Caption, label, property and style
  await clickCanvas(page, -150, 0);
  await field('Caption').locator('input').fill('Camp');
  await field('Labels').getByRole('button', { name: 'Label' }).click();
  await field('Labels').locator('input').fill('Place');
  await field('Properties').getByRole('button', { name: 'Property' }).click();
  await field('Properties').locator('input').nth(0).fill('altitude');
  await field('Properties').locator('input').nth(1).fill('4360');
  await inspector
    .getByRole('row')
    .filter({ hasText: 'border-width:' })
    .locator('input')
    .first()
    .fill('9');
  await expect.poll(firstNode).toMatchObject({
    position: { x: -150, y: 0 },
    caption: 'Camp',
    labels: ['Place'],
    properties: { altitude: '4360' },
    style: { 'border-width': 9 },
  });

  // Move, undo and redo
  await dragCanvas(page, [-150, 0], [-150, -120]);
  await expect
    .poll(async () => Math.round((await firstNode())?.position.y ?? 0))
    .toBeLessThan(-100);
  const movedPosition = (await firstNode())?.position;

  await page.locator('button:has(.undo.icon)').first().click();
  await expect
    .poll(async () => (await firstNode())?.position)
    .toEqual({ x: -150, y: 0 });
  await page.locator('button:has(.redo.icon)').click();
  await expect
    .poll(async () => (await firstNode())?.position)
    .toEqual(movedPosition);

  // Reload
  const beforeReload = await storedDiagram();
  await page.reload();
  await expect(page.getByText('Saved to Web Browser storage')).toBeVisible();
  expect(await storedDiagram()).toEqual(beforeReload);

  // Delete the node, and its relationship with it
  await inspector.getByRole('button', { name: 'Add Node' }).waitFor();
  await page.keyboard.press('Control+a');
  await inspector.getByRole('button', { name: 'Delete' }).click();
  await expect
    .poll(async () => {
      const graph = (await storedDiagram())?.graph;
      return [graph?.nodes.length, graph?.relationships.length];
    })
    .toEqual([0, 0]);
});
