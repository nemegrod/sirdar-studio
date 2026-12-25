// creates a polygon for an arrow head facing right, with its point at the origin.
export default function arrowHead(ctx, headHeight, chinHeight, headWidth, fill, stroke) {
  ctx.polygon([
    {x: chinHeight - headHeight, y: 0},
    {x: -headHeight, y: headWidth / 2},
    {x: 0, y: 0},
    {x: -headHeight, y: -headWidth / 2}
  ], fill, stroke)
}

// Strokes the current path as the shaft and adds the head. moveToHead places
// the point of the head at the origin, facing right.
export function strokeShaftAndHead(ctx, dimensions, moveToHead) {
  const {arrowWidth, arrowColor, hasArrowHead, headWidth, headHeight, chinHeight, dash, openHead, unfilledShaft} = dimensions
  if (dash) ctx.setLineDash(dash)
  ctx.lineWidth = arrowWidth
  ctx.strokeStyle = arrowColor
  // SVG fills a path by default, which blackens an arrow with a bend
  if (unfilledShaft) ctx.fillStyle = 'none'
  ctx.stroke()
  if (!hasArrowHead) return

  if (dash) ctx.setLineDash([])
  moveToHead()
  if (openHead) {
    ctx.polyLine([
      {x: -headHeight, y: headWidth / 2},
      {x: chinHeight - headHeight, y: 0},
      {x: -headHeight, y: -headWidth / 2}
    ])
  } else {
    ctx.fillStyle = arrowColor
    arrowHead(ctx, headHeight, chinHeight, headWidth, true, false)
    ctx.fill()
  }
}
