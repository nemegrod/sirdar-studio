import { test as base, expect, type Page } from '@playwright/test';

const appHost = 'localhost:4300';

export interface RecentEntry {
  mode: string;
  fileId: string;
  diagramName: string;
  timestamp: number;
}

export interface Graph {
  nodes: {
    id: string;
    position: { x: number; y: number };
    caption: string;
    labels: string[];
    properties: Record<string, string>;
    style: Record<string, unknown>;
  }[];
  relationships: {
    id: string;
    fromId: string;
    toId: string;
    type: string;
    properties: Record<string, string>;
    style: Record<string, unknown>;
  }[];
  style: Record<string, unknown>;
}

export interface StoredDiagram {
  graph: Graph;
  diagramName: string;
}

interface Fixtures {
  blockFonts: boolean;
  requestGuard: void;
  seed: (
    entries: RecentEntry[],
    graphs: Record<string, StoredDiagram>
  ) => Promise<void>;
  storedDiagram: () => Promise<StoredDiagram | null>;
}

export const test = base.extend<Fixtures>({
  blockFonts: [false, { option: true }],

  requestGuard: [
    async ({ context, blockFonts }, use) => {
      const unexpected: string[] = [];
      await context.route(
        (url) => url.protocol === 'http:' || url.protocol === 'https:',
        (route) => {
          const { host, pathname } = new URL(route.request().url());
          if (host !== appHost) {
            unexpected.push(route.request().url());
            return route.abort();
          }
          return blockFonts && pathname.startsWith('/fonts/')
            ? route.abort()
            : route.continue();
        }
      );
      await use();
      expect(unexpected, 'requests to other hosts').toEqual([]);
    },
    { auto: true },
  ],

  seed: async ({ page }, use) => {
    await use(async (entries, graphs) => {
      await page.addInitScript(
        ({ entries, graphs }) => {
          // A reload must keep what the app has saved.
          if (sessionStorage.getItem('seeded')) return;
          sessionStorage.setItem('seeded', 'true');
          localStorage.setItem('sirdar-studio.helpDismissed', 'true');
          localStorage.setItem(
            'sirdar-studio.recentlyAccessedDiagrams',
            JSON.stringify(entries)
          );
          for (const [fileId, diagram] of Object.entries(graphs)) {
            localStorage.setItem('GRAPH|' + fileId, JSON.stringify(diagram));
          }
        },
        { entries, graphs }
      );
    });
  },

  storedDiagram: async ({ page }, use) => {
    await use(() => readStoredDiagram(page));
  },
});

export { expect };

export const readStoredDiagram = (page: Page): Promise<StoredDiagram | null> =>
  page.evaluate(() => {
    const match = /^#\/local\/id=(.*)/.exec(window.location.hash);
    return match
      ? JSON.parse(localStorage.getItem('GRAPH|' + match[1]) ?? 'null')
      : null;
  });

/** How many font files of the family the page has loaded. */
export const loadedFaces = (page: Page, family: string): Promise<number> =>
  page.evaluate((family) => {
    let count = 0;
    document.fonts.forEach((face) => {
      if (
        face.family.replace(/"/g, '') === family &&
        face.status === 'loaded'
      ) {
        count++;
      }
    });
    return count;
  }, family);

export const localEntry = (
  fileId: string,
  diagramName: string
): RecentEntry => ({
  mode: 'LOCAL_STORAGE',
  fileId,
  diagramName,
  timestamp: Date.UTC(2026, 0, 1),
});

export const driveEntry: RecentEntry = {
  mode: 'GOOGLE_DRIVE',
  fileId: 'invented',
  diagramName: 'Invented Drive diagram',
  timestamp: Date.UTC(2026, 0, 2),
};

export const twoNodes = (diagramName = 'Seeded'): StoredDiagram => ({
  diagramName,
  graph: {
    nodes: [
      {
        id: 'n0',
        position: { x: -150, y: 0 },
        caption: '',
        labels: [],
        properties: {},
        style: {},
      },
      {
        id: 'n1',
        position: { x: 150, y: 0 },
        caption: '',
        labels: [],
        properties: {},
        style: {},
      },
    ],
    relationships: [],
    style: {},
  },
});

const canvasPoint = async (page: Page, x: number, y: number) => {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('The canvas is not visible');
  return { x: box.x + box.width / 2 + x, y: box.y + box.height / 2 + y };
};

/** Positions are relative to the center of the canvas. */
export const clickCanvas = async (page: Page, x: number, y: number) => {
  const point = await canvasPoint(page, x, y);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.up();
};

/** Positions are relative to the center of the canvas. */
export const dragCanvas = async (
  page: Page,
  from: [number, number],
  to: [number, number]
) => {
  const start = await canvasPoint(page, ...from);
  const end = await canvasPoint(page, ...to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
};

export const openMenu = async (page: Page) => {
  await page.getByAltText('Sirdar Studio logo').hover();
};

export const menuItem = (page: Page, name: string) =>
  page
    .locator('.ui.simple.dropdown')
    .getByRole('option', { name, exact: true });

export const openRecentMenu = async (page: Page) => {
  await openMenu(page);
  await page
    .locator('.ui.simple.dropdown .item > .text')
    .filter({ hasText: /^Open$/ })
    .hover();
};

export const dialog = (page: Page) => page.locator('.ui.modal.visible');

export const savedStatus = (page: Page) =>
  page.getByText('Saved to Web Browser storage');
