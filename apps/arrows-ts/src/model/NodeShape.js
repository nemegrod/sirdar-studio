import { Vector } from './Vector';

/**
 * The outline of a node around its centre: a rectangle grown by a radius in
 * every direction. A circle has a rectangle without size (LLD 5.15).
 */
export class NodeShape {
  constructor(coreWidth, coreHeight, cornerRadius) {
    this.coreWidth = coreWidth;
    this.coreHeight = coreHeight;
    this.cornerRadius = cornerRadius;
  }

  static circle(radius) {
    return new NodeShape(0, 0, radius);
  }

  get halfWidth() {
    return this.coreWidth + this.cornerRadius;
  }

  get halfHeight() {
    return this.coreHeight + this.cornerRadius;
  }

  // Of the circle that encloses the shape
  get radius() {
    return Math.hypot(this.coreWidth, this.coreHeight) + this.cornerRadius;
  }

  get isCircle() {
    return this.coreWidth === 0 && this.coreHeight === 0;
  }

  get upperRight() {
    const corner = this.cornerRadius * Math.SQRT1_2;
    return new Vector(this.coreWidth + corner, -(this.coreHeight + corner));
  }

  grow(margin) {
    return new NodeShape(
      this.coreWidth,
      this.coreHeight,
      this.cornerRadius + margin
    );
  }

  towards(other, ratio) {
    const between = (a, b) => (1 - ratio) * a + ratio * b;
    return new NodeShape(
      between(this.coreWidth, other.coreWidth),
      between(this.coreHeight, other.coreHeight),
      between(this.cornerRadius, other.cornerRadius)
    );
  }

  // From the edge to the point, or to the edge of `other` with its centre there.
  // Negative inside.
  distance({ dx, dy }, other = none) {
    const x = Math.abs(dx) - (this.coreWidth + other.coreWidth);
    const y = Math.abs(dy) - (this.coreHeight + other.coreHeight);
    return (
      Math.hypot(Math.max(x, 0), Math.max(y, 0)) +
      Math.min(Math.max(x, y), 0) -
      (this.cornerRadius + other.cornerRadius)
    );
  }

  // From the centre to the edge of the shape grown by the margin
  reach(angle, margin = 0) {
    const radius = this.cornerRadius + margin;
    if (this.isCircle) {
      return radius;
    }
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const toSide = (this.coreWidth + radius) / cos;
    if (toSide * sin <= this.coreHeight) {
      return toSide;
    }
    const toTop = (this.coreHeight + radius) / sin;
    if (toTop * cos <= this.coreWidth) {
      return toTop;
    }
    const along = this.coreWidth * cos + this.coreHeight * sin;
    const across = this.coreWidth * sin - this.coreHeight * cos;
    return along + Math.sqrt(Math.max(radius * radius - across * across, 0));
  }
}

const none = NodeShape.circle(0);
