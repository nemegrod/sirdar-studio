import { type Page } from '@playwright/test';
import {
  dialog,
  expect,
  loadedFaces,
  localEntry,
  menuItem,
  openMenu,
  test,
  twoNodes,
} from './fixtures';

const description =
  'Draw and explore RDF and property graphs in the browser. Import Turtle to see your RDF as a graph, and export to Turtle, JSON, PNG or SVG.';

const expectNoUpstreamLink = async (page: Page) => {
  await expect(page.locator('a[href*="neo4j.com"]')).toHaveCount(0);
};

test('shows the product name, logo and footer', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('<title>Sirdar Studio</title>');
  const manifest = await (await request.get('/manifest.json')).json();
  expect(manifest).toMatchObject({
    name: 'Sirdar Studio',
    short_name: 'Sirdar Studio',
  });

  await page.goto('/');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    description
  );
  await expect(page).toHaveTitle('Untitled graph - Sirdar Studio');
  await expect(page.locator('footer')).toHaveText('Sirdar StudioHelpAbout');
  const logo = page.getByAltText('Sirdar Studio logo');
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await expect(dialog(page)).toContainText('Keyboard shortcuts');
  // The font of the interface comes from the app itself
  await expect.poll(() => loadedFaces(page, 'Lato')).toBeGreaterThan(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expectNoUpstreamLink(page);
});

test('About opens from the menu and the footer, also without network', async ({
  page,
  context,
  seed,
}) => {
  await seed([localEntry('seeded', 'Seeded')], { seeded: twoNodes() });
  await page.goto('/');
  await expect(page).toHaveTitle('Seeded - Sirdar Studio');
  await context.setOffline(true);

  await openMenu(page);
  await menuItem(page, 'About').click();
  await expect(dialog(page)).toContainText('About Sirdar Studio');
  await expect(dialog(page)).toContainText(description);
  await expect(dialog(page)).toContainText('Neo4j Labs');
  await expect(dialog(page).locator('pre')).toContainText('Apache License');
  await expect(dialog(page).locator('pre')).toContainText(
    'END OF TERMS AND CONDITIONS'
  );
  await expectNoUpstreamLink(page);
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  await expect(dialog(page)).toHaveCount(0);

  await page.locator('footer').getByText('About').click();
  await expect(dialog(page)).toContainText('About Sirdar Studio');
  await dialog(page).getByRole('button', { name: 'Done' }).click();

  await page.locator('footer').getByText('Help').click();
  for (const heading of ['Move around', 'Select and arrange', 'In view mode']) {
    await expect(dialog(page)).toContainText(heading);
  }
  await expect(dialog(page)).toContainText('Keyboard shortcuts');
  await expect(page.locator('iframe')).toHaveCount(0);
  await expectNoUpstreamLink(page);
});
