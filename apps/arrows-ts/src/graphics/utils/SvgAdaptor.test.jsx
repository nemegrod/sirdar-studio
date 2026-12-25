import SvgAdaptor from './SvgAdaptor';

// jsdom has no canvas; the constructor asks for one only to measure text
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => vi.restoreAllMocks());

const newAdaptor = () => new SvgAdaptor(100, 100);

const points = [
  { x: 0, y: 0 },
  { x: 5, y: 5 },
  { x: 10, y: 0 },
];

const shapes = {
  path: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
  },
  polyline: (ctx) => ctx.polyLine(points),
  rect: (ctx) => ctx.rect(0, 0, 10, 10, 2, true, true),
};

// The first shape of a group puts its attributes on the group, so a shape
// inherits what it does not have itself
const dashOf = (element) =>
  element.closest('[stroke-dasharray]')?.getAttribute('stroke-dasharray') ??
  null;

describe.each(Object.entries(shapes))('a dashed %s', (tagName, draw) => {
  it('has the dash, has none after it is cleared, and does not pass it on', () => {
    const ctx = newAdaptor();

    ctx.save('dashed');
    ctx.setLineDash([4, 3]);
    draw(ctx);
    ctx.setLineDash([]);
    draw(ctx);
    ctx.restore();
    ctx.save('sibling');
    draw(ctx);
    ctx.restore();

    const [dashed, cleared] = ctx.rootElement.querySelectorAll(
      `.dashed > ${tagName}`
    );
    const sibling = ctx.rootElement.querySelector(`.sibling > ${tagName}`);
    expect(dashOf(dashed)).toBe('4 3');
    expect(cleared.getAttribute('stroke-dasharray')).toBe('none');
    expect(dashOf(sibling)).toBeNull();
  });
});
