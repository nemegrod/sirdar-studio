import { NodeShape } from '../model/NodeShape';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import { ViewTransformation } from '../state/ViewTransformation';
import { PinMarkers } from './PinMarkers';

const shape = NodeShape.circle(50);
const visualGraph = {
  style: { 'background-color': '#ffffff' },
  nodes: {
    n0: { id: 'n0', position: new Point(0, 0), shape },
    n1: { id: 'n1', position: new Point(40, -40), shape },
  },
};
const corner = 50 * Math.SQRT1_2;

it.each([1, 0.2, 3])(
  'is hit at the upper right of its node at zoom %s',
  (scale) => {
    const markers = new PinMarkers(
      visualGraph,
      { n0: true },
      new ViewTransformation(scale, new Vector(100, 100))
    );
    const centre = new Point(100 + corner * scale, 100 - corner * scale);
    // The marker lies over the unpinned node n1
    expect(markers.nodeAtPoint(centre)).toEqual('n0');
    expect(markers.nodeAtPoint(centre.translate(new Vector(13, 0)))).toEqual(
      'n0'
    );
    expect(markers.nodeAtPoint(centre.translate(new Vector(15, 0)))).toBeNull();
  }
);

it('gives no node without pins', () => {
  const markers = new PinMarkers(visualGraph, {}, new ViewTransformation());
  expect(markers.nodeAtPoint(new Point(corner, -corner))).toBeNull();
});
