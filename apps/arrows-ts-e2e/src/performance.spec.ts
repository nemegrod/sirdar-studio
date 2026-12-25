import { expect, localEntry, type StoredDiagram, test } from './fixtures';

const nodeCount = 100;
const arrowCount = 150;

// Every node has an arrow from an earlier one, and the rest go across
const invented = (): StoredDiagram => ({
  diagramName: 'Invented',
  graph: {
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      id: `n${i}`,
      position: { x: (i % 10) * 200, y: Math.floor(i / 10) * 200 },
      caption: `Node ${i}`,
      labels: [],
      properties: {},
      style: {},
    })),
    relationships: Array.from({ length: arrowCount }, (_, i) => {
      const to = (i % (nodeCount - 1)) + 1;
      const from =
        i < nodeCount - 1 ? Math.floor((to - 1) / 3) : (to + 37) % nodeCount;
      return {
        id: `r${i}`,
        fromId: `n${from}`,
        toId: `n${to}`,
        type: 'LEADS_TO',
        properties: {},
        style: {},
      };
    }),
    style: {},
  },
});

// Evidence for NFR-008 only on a desktop computer with --headed (LLD 12)
test('the live layout is smooth and comes to rest', async ({ page, seed }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const record = { redraws: [] as number[], frames: [] as number[] };
    Object.assign(window, { record });
    const { clearRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      record.redraws.push(performance.now());
      return clearRect.apply(this, args);
    };
    const { requestAnimationFrame } = window;
    window.requestAnimationFrame = (callback) => {
      record.frames.push(performance.now());
      return requestAnimationFrame(callback);
    };
  });
  await seed([localEntry('invented', 'Invented')], { invented: invented() });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'View' })).toBeEnabled();
  await page.waitForTimeout(1000);

  const result = await page.evaluate(async () => {
    const { record } = window as unknown as {
      record: { redraws: number[]; frames: number[] };
    };
    const sleep = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const view = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === 'View'
    );
    const start = performance.now();
    view?.click();
    // An observer, since polling would disturb the measurement
    const rest = await new Promise<number>((resolve) => {
      new MutationObserver((_, observer) => {
        if (document.querySelector('[data-moving="false"]')) {
          observer.disconnect();
          resolve(performance.now());
        }
      }).observe(document.body, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: ['data-moving'],
      });
    });
    const redraws = record.redraws.filter((time) => time > start);
    const perSecond = Array.from(
      { length: Math.floor((rest - start) / 1000) },
      (_, second) =>
        redraws.filter((time) => Math.floor((time - start) / 1000) === second)
          .length
    );
    // The redraw of the last positions comes after the attribute has changed
    await sleep(200);
    const atRest = [record.redraws.length, record.frames.length];
    await sleep(1000);
    return {
      perSecond,
      total: redraws.length,
      restAfter: Math.round(rest - start),
      redrawsAtRest: record.redraws.length - atRest[0],
      framesAtRest: record.frames.length - atRest[1],
    };
  });
  console.log('NFR-008', JSON.stringify(result));

  expect(result.redrawsAtRest).toBe(0);
  expect(result.framesAtRest).toBe(0);
  expect(result.restAfter).toBeLessThanOrEqual(10_000);
  expect(Math.min(...result.perSecond)).toBeGreaterThanOrEqual(20);
});
