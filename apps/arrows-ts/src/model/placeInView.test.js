import BoundingBox from '../graphics/utils/BoundingBox';
import { NodeShape } from './NodeShape';
import { placeInView } from './placeInView';
import { Point } from './Point';

const radius = 54;
const shape = NodeShape.circle(radius);
const area = new BoundingBox(0, 800, 0, 600);
const node = (x, y) => ({ position: new Point(x, y), shape });
const gapTo = (point, other) =>
  point.vectorFrom(other.position).distance() - 2 * radius;
const expectVisible = ({ x, y }) => {
  expect(x).toBeGreaterThanOrEqual(area.left + radius);
  expect(x).toBeLessThanOrEqual(area.right - radius);
  expect(y).toBeGreaterThanOrEqual(area.top + radius);
  expect(y).toBeLessThanOrEqual(area.bottom - radius);
};

it('takes the middle when it is free', () => {
  expect(placeInView({ nodes: [], shape, area })).toEqual(new Point(400, 300));
});

it('takes a near free place when the middle is taken, the same twice', () => {
  const nodes = [node(400, 300)];
  const place = placeInView({ nodes, shape, area });
  expectVisible(place);
  expect(gapTo(place, nodes[0])).toBeGreaterThanOrEqual(20);
  expect(gapTo(place, nodes[0])).toBeLessThan(60);
  expect(placeInView({ nodes, shape, area })).toEqual(place);
});

it('stays visible when there is no room', () => {
  const nodes = [];
  for (let x = 0; x <= 800; x += 100) {
    for (let y = 0; y <= 600; y += 100) nodes.push(node(x, y));
  }
  expectVisible(placeInView({ nodes, shape, area }));
});

it('takes the middle of an area smaller than the node', () => {
  const small = new BoundingBox(0, 50, 0, 40);
  expect(placeInView({ nodes: [node(0, 0)], shape, area: small })).toEqual(
    new Point(25, 20)
  );
});

it('finds the place beside a high table', () => {
  const high = {
    position: new Point(400, 300),
    shape: new NodeShape(48, 274, 6),
  };
  const place = placeInView({ nodes: [high], shape, area });
  expectVisible(place);
  const gap = high.shape.distance(place.vectorFrom(high.position), shape);
  expect(gap).toBeGreaterThanOrEqual(20);
  // Inside the circle that encloses the table
  expect(Math.abs(place.x - 400)).toBeLessThan(high.shape.radius);
});
