import { NodeShape } from './NodeShape';
import { Vector } from './Vector';

// 100 wide and 200 high, with corners of radius 10
const table = new NodeShape(40, 90, 10);
const directed = (angle, length) => new Vector(length, 0).rotate(angle);

it('gives the old numbers for a circle', () => {
  const circle = NodeShape.circle(54);
  [0, 0.3, Math.PI / 2, 2.5, -1.2, Math.PI].forEach((angle) => {
    expect(circle.reach(angle)).toBe(54);
    expect(circle.reach(angle, 5)).toBe(59);
  });
  expect(circle.distance(new Vector(30, -40))).toBeCloseTo(50 - 54, 10);
  expect(circle.distance(new Vector(60, 80))).toBeCloseTo(100 - 54, 10);
  expect(circle).toMatchObject({
    isCircle: true,
    radius: 54,
    halfWidth: 54,
    halfHeight: 54,
  });
});

it('has the edge of a rectangle where it reaches', () => {
  expect(table.reach(0)).toBeCloseTo(50, 10);
  expect(table.reach(-Math.PI / 2)).toBeCloseTo(100, 10);
  const throughCorner = Math.atan2(97, 47);
  [0, 0.4, throughCorner, Math.PI / 2, 2, -throughCorner, Math.PI].forEach(
    (angle) =>
      [0, 5].forEach((margin) =>
        expect(
          table.distance(directed(angle, table.reach(angle, margin)))
        ).toBeCloseTo(margin, 8)
      )
  );
  expect(table.distance(new Vector(0, 0))).toBeCloseTo(-50, 10);
  expect(table.distance(new Vector(0, 95))).toBeCloseTo(-5, 10);
});

it('measures between the edges of two shapes', () => {
  expect(table.distance(new Vector(130, 60), table)).toBeCloseTo(30, 10);
  expect(table.distance(new Vector(130, 0), NodeShape.circle(20))).toBeCloseTo(
    60,
    10
  );
  expect(table.distance(new Vector(60, 0), table)).toBeLessThan(0);
});

it('grows and turns into another shape', () => {
  expect(table.grow(10)).toMatchObject({ halfWidth: 60, halfHeight: 110 });
  expect(table.towards(NodeShape.circle(30), 0)).toEqual(table);
  expect(table.towards(NodeShape.circle(30), 0.5)).toMatchObject({
    halfWidth: 40,
    halfHeight: 65,
  });
  const { upperRight } = table;
  expect(upperRight.dx).toBeGreaterThan(0);
  expect(upperRight.dy).toBeLessThan(0);
  expect(table.distance(upperRight)).toBeCloseTo(0, 10);
});
