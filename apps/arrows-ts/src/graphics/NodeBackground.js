import {selectionBorder, selectionHandle} from "../model/colors";
import {getCachedImage} from "./utils/ImageCache";
import {adaptForBackground} from "./backgroundColorAdaption";

// The rings that tell an RDF class apart from an individual by shape. Without a
// border, the fill may not show the edge of the node, so a second ring marks it.
export const classRing = (internalRadius, style) => {
  const borderWidth = style('border-width')
  const rings = borderWidth > 0 ? 1 : 2
  const inset = Math.min(8, internalRadius / 4)
  // Thinner on a node too small for the rings, so that they cannot turn inside out
  const width = Math.max(0, Math.min(Math.max(3, borderWidth), (internalRadius - inset - 1) / rings))
  // The radius left free inside the inner ring
  const clearRadius = Math.max(0, internalRadius - inset - rings * width)
  return {
    clearRadius,
    width,
    radius: clearRadius + width / 2,
    edgeRadius: rings === 2 ? internalRadius - width / 2 : undefined,
    color: style(borderWidth > 0 ? 'border-color' : 'caption-color')
  }
}

export class NodeBackground {
  constructor(position, internalRadius, editing, style, imageCache, ring) {
    this.position = position;
    this.internalRadius = internalRadius;
    this.ring = ring
    this.editing = editing
    this.backgroundColor = style('node-color')
    this.borderWidth = style('border-width')
    this.borderColor = style('border-color')
    this.selectionColor = adaptForBackground(this.editing ? selectionHandle : selectionBorder, style)
    const backgroundImageUrl = style('node-background-image')
    if (!!backgroundImageUrl) {
      this.imageInfo = getCachedImage(imageCache, backgroundImageUrl)
    }
  }

  movedTo(position) {
    return Object.assign(Object.create(NodeBackground.prototype), this, {position})
  }

  draw(ctx) {
    ctx.save()
    ctx.fillStyle = this.backgroundColor
    ctx.strokeStyle = this.borderColor
    ctx.lineWidth = this.borderWidth
    ctx.circle(this.position.x, this.position.y, this.internalRadius + this.borderWidth / 2, true, this.borderWidth > 0)
    if (!!this.imageInfo) {
      ctx.imageInCircle(this.imageInfo, this.position.x, this.position.y, this.internalRadius)
    }
    if (this.ring) {
      ctx.strokeStyle = this.ring.color
      ctx.lineWidth = this.ring.width
      ctx.circle(this.position.x, this.position.y, this.ring.radius, false, true)
      if (this.ring.edgeRadius !== undefined) {
        ctx.circle(this.position.x, this.position.y, this.ring.edgeRadius, false, true)
      }
    }
    ctx.restore()
  }

  drawSelectionIndicator(ctx) {
    ctx.save()
    const indicatorWidth = 10
    ctx.strokeStyle = this.selectionColor
    ctx.lineWidth = indicatorWidth
    ctx.circle(this.position.x, this.position.y, this.internalRadius + this.borderWidth, false, true)
    ctx.restore()
  }
}