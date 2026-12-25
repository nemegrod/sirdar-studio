import {selectionBorder, selectionHandle} from "../model/colors";
import {Point} from "../model/Point";
import BoundingBox from "./utils/BoundingBox";
import {adaptForBackground} from "./backgroundColorAdaption";

const boxPosition = (orientation, width) => {
  const horizontalPosition = (() => {
    switch (orientation.horizontal) {
      case 'start':
        return 0
      case 'center':
        return -width / 2
      case 'end':
        return -width
    }
  })()
  return new Point(horizontalPosition, 0)
}

export class RelationshipType {
  constructor(text, orientation, editing, style, textMeasurement) {
    this.text = text
    this.editing = editing
    this.padding = style('type-padding')
    this.borderWidth = style('type-border-width')
    this.fontColor = style('type-color')
    this.borderColor = style('type-border-color')
    this.backgroundColor = style('type-background-color')
    this.selectionColor = adaptForBackground(this.editing ? selectionHandle : selectionBorder, style)
    this.font = {
      fontWeight: 'normal',
      fontSize: style('type-font-size'),
      fontFamily: style('font-family')
    }
    textMeasurement.font = this.font
    this.textWidth = textMeasurement.measureText(text).width
    this.width = this.textWidth + (this.padding + this.borderWidth) * 2
    this.height = this.font.fontSize + (this.padding + this.borderWidth) * 2
    this.cornerRadius = this.padding
    this.textLeft = this.borderWidth + this.padding
    this.boxPosition = boxPosition(orientation, this.width)
  }

  get type() {
    return 'TYPE'
  }

  draw(ctx) {
    if (this.text) {
      ctx.save()
      ctx.translate(...this.boxPosition.xy)
      ctx.fillStyle = this.backgroundColor
      ctx.strokeStyle = this.borderColor
      ctx.lineWidth = this.borderWidth
      ctx.rect(
        this.borderWidth / 2,
        this.borderWidth / 2,
        this.width - this.borderWidth,
        this.height - this.borderWidth,
        this.cornerRadius,
        true,
        this.borderWidth > 0
      )
      if (!this.editing || this.alwaysShowText) {
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = this.font
        ctx.fillStyle = this.fontColor
        ctx.fillText(this.text, this.textLeft, this.height / 2)
      }
      ctx.restore()
    }
  }

  drawSelectionIndicator(ctx) {
    if (this.text) {
      const indicatorWidth = 10
      ctx.save()
      ctx.translate(...this.boxPosition.xy)
      ctx.strokeStyle = this.selectionColor
      ctx.lineWidth = indicatorWidth
      ctx.rect(
        this.borderWidth / 2,
        this.borderWidth / 2,
        this.width - this.borderWidth,
        this.height - this.borderWidth,
        this.cornerRadius,
        false,
        true
      )
      ctx.restore()
    }
  }

  boundingBox() {
    const left = this.boxPosition.x
    const top = this.boxPosition.y

    return new BoundingBox(left, left + this.width, top, top + this.height)
  }

  distanceFrom(point) {
    return this.boundingBox().contains(point) ? 0 : Infinity
  }
}

// The pill with a dashed border that stands where the predicate would be. Its
// "?" is not text of the diagram, so it stays while the arrow is being edited.
export class MissingPredicate extends RelationshipType {
  constructor(orientation, editing, style, textMeasurement) {
    super('?', orientation, editing, style, textMeasurement)
    const styledWidth = this.borderWidth
    // The default border width of a type is 0, but the pill needs its outline
    this.borderWidth = Math.max(2, styledWidth)
    this.borderColor = styledWidth > 0 ? this.borderColor : this.fontColor
    this.height = this.font.fontSize + (this.padding + this.borderWidth) * 2
    this.width = Math.max(this.height, this.textWidth + (this.padding + this.borderWidth) * 2)
    this.cornerRadius = (this.height - this.borderWidth) / 2
    this.textLeft = (this.width - this.textWidth) / 2
    this.alwaysShowText = true
    this.boxPosition = boxPosition(orientation, this.width)
  }

  draw(ctx) {
    ctx.save()
    ctx.setLineDash([3 * this.borderWidth, 2 * this.borderWidth])
    super.draw(ctx)
    ctx.restore()
  }
}

