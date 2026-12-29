import { Point } from './Point';

const smallestGap = 20;

const clearanceAt = (point, shape, nodes) =>
  Math.min(
    ...nodes.map((node) =>
      node.shape.distance(point.vectorFrom(node.position), shape)
    )
  );

// Points on the edge of a square, in the same order every time
const ringAround = (centre, ring, step) => {
  if (ring === 0) {
    return [centre];
  }
  const points = [];
  for (let row = -ring; row <= ring; row++) {
    const columnStep = Math.abs(row) === ring ? 1 : 2 * ring;
    for (let column = -ring; column <= ring; column += columnStep) {
      points.push(new Point(centre.x + column * step, centre.y + row * step));
    }
  }
  return points;
};

/**
 * A place for a new node that is wholly inside the area, as near its middle as
 * there is room. Without room, the place that covers other nodes the least.
 */
export const placeInView = ({ nodes, shape, area }) => {
  const centre = new Point(
    (area.left + area.right) / 2,
    (area.top + area.bottom) / 2
  );
  const halfWidth = Math.max(area.width / 2 - shape.halfWidth, 0);
  const halfHeight = Math.max(area.height / 2 - shape.halfHeight, 0);
  const inArea = ({ x, y }) =>
    Math.abs(x - centre.x) <= halfWidth && Math.abs(y - centre.y) <= halfHeight;
  // A node without a size would give an endless search
  const step = Math.max(shape.halfWidth / 2, 1);

  let best = centre;
  let bestClearance = -Infinity;
  for (let ring = 0; ring * step <= Math.max(halfWidth, halfHeight); ring++) {
    for (const point of ringAround(centre, ring, step).filter(inArea)) {
      const clearance = clearanceAt(point, shape, nodes);
      if (clearance >= smallestGap) {
        return point;
      }
      if (clearance > bestClearance) {
        best = point;
        bestClearance = clearance;
      }
    }
  }
  return best;
};
