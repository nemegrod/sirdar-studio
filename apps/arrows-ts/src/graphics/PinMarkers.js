import { selectionHandle } from '../model/colors';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import { adaptForBackground } from './backgroundColorAdaption';

const markerRadius = 10;
const hitRadius = 14;
const upperRight = new Vector(1, 0).rotate(-Math.PI / 4);

// All sizes are in screen pixels and do not follow the zoom (UX-V4)
export class PinMarkers {
  constructor(visualGraph, pins, viewTransformation) {
    this.markers = Object.values(visualGraph.nodes)
      .filter(({ id }) => pins[id])
      .map(({ id, position, radius }) => ({
        nodeId: id,
        centre: viewTransformation.transform(
          position.translate(upperRight.scale(radius))
        ),
      }));
    this.glyphColor = visualGraph.style['background-color'];
    this.discColor = adaptForBackground(
      selectionHandle,
      (key) => visualGraph.style[key]
    );
  }

  nodeAtPoint(canvasPosition) {
    const [closest] = this.markers
      .map(({ nodeId, centre }) => ({
        nodeId,
        distance: centre.vectorFrom(canvasPosition).distance(),
      }))
      .filter(({ distance }) => distance <= hitRadius)
      .sort((a, b) => a.distance - b.distance);
    return closest ? closest.nodeId : null;
  }

  draw(ctx) {
    this.markers.forEach(({ centre }) => {
      ctx.save();
      ctx.translate(...centre.xy);
      ctx.fillStyle = this.discColor;
      ctx.circle(0, 0, markerRadius, true, false);
      ctx.fillStyle = this.glyphColor;
      pinGlyph.forEach((points) => ctx.polygon(points, true, false));
      ctx.restore();
    });
  }
}

const polygon = (...coordinates) =>
  coordinates.map(([x, y]) => new Point(x, y));

const pinGlyph = [
  // Head and body
  polygon(
    [-3, -6],
    [3, -6],
    [3, -4.5],
    [2, -4],
    [2, -1],
    [4, 1],
    [4, 2],
    [-4, 2],
    [-4, 1],
    [-2, -1],
    [-2, -4],
    [-3, -4.5]
  ),
  // Needle
  polygon([-0.8, 2], [0.8, 2], [0, 6.5]),
];
