import {getStyleSelector} from "../selectors/style";
import {NodeLabelsOutsideNode} from "./NodeLabelsOutsideNode";
import {NodeCaptionInsideNode} from "./NodeCaptionInsideNode";
import {classRing, NodeBackground} from "./NodeBackground";
import {PropertiesOutside} from "./PropertiesOutside";
import {neighbourPositions} from "../model/Graph";
import BoundingBox from "./utils/BoundingBox";
import {NodeCaptionOutsideNode} from "./NodeCaptionOutsideNode";
import {NodePropertiesInside} from "./NodePropertiesInside";
import {bisect} from "./bisect";
import {NodeLabelsInsideNode} from "./NodeLabelsInsideNode";
import {NodeCaptionFillNode} from "./NodeCaptionFillNode";
import {NodeIconInside} from "./NodeIconInside";
import {IconOutside} from "./IconOutside";
import {distribute} from "./circumferentialDistribution";
import {orientationAngles, orientationFromAngle, orientationFromName} from "./circumferentialTextAlignment";
import {Vector} from "../model/Vector";
import {ComponentStack} from "./ComponentStack";
import {isRdf} from "../model/rdf/notation";
import {ONTOLOGY} from "../model/rdf/layers";
import {isClassTable, nodeShape} from "../model/rdf/classTable";
import {ClassTable} from "./ClassTable";

const automaticOrientation = (node, graph) => {
  const neighbourObstacles = neighbourPositions(node, graph).map(position => {
    return { angle: position.vectorFrom(node.position).angle() }
  })
  return orientationFromAngle(distribute(orientationAngles, neighbourObstacles))
}

export default class VisualNode {
  constructor(node, graph, selected, editing, measureTextContext, imageCache) {
    this.node = node
    this.selected = selected
    this.editing = editing
    this.measureTextContext = measureTextContext
    this.imageCache = imageCache

    const style = styleAttribute => getStyleSelector(node, styleAttribute)(graph)

    this.internalRadius = style('radius')
    this.shape = nodeShape(node, graph)
    this.radius = this.shape.radius
    this.outsideComponentRadius = this.radius + style('node-margin')
    this.internalVerticalOffset = 0
    this.internalScaleFactor = undefined
    this.insideComponents = new ComponentStack()
    this.outsideComponents = new ComponentStack()

    if (isClassTable(node, graph)) {
      // The table is the whole node: no ring, icon, image or label (FR-043(f))
      this.background = new ClassTable(node, graph, editing, style, measureTextContext)
      this.internalScaleFactor = 1
      this.outsideOffset = new Vector(0, 0)
      return
    }

    const ring = isRdf(graph) && node.layer === ONTOLOGY ? classRing(this.internalRadius, style) : undefined
    this.fitRadius = this.internalRadius - style('node-padding')
    if (ring) {
      // Inside parts stay within the ring; the radius of the node does not change.
      // The padding gives way on a small class, so that its caption does not vanish.
      this.fitRadius = Math.max(1, ring.clearRadius - Math.min(style('node-padding'), ring.clearRadius / 4))
    }
    this.background = new NodeBackground(node.position, this.internalRadius, editing, style, imageCache, ring)

    const captionPosition = style('caption-position')
    const labelPosition = style('label-position')
    const propertyPosition = style('property-position')
    const iconImage = style('node-icon-image')
    const iconPosition = style('icon-position')
    const hasIcon = !!iconImage
    // A node of an RDF diagram is edited as the user wrote it, and can get a label when it has none
    const caption = (editing ? node.writtenCaption : undefined) ?? node.caption ?? ''
    const hasCaption = !!caption || (!!editing && isRdf(graph))
    const hasLabels = node.labels.length > 0
    // A repeated key in RDF ends in spaces, which are not drawn
    const keyText = isRdf(graph) ? key => key.trimEnd() : undefined
    const hasProperties = Object.keys(node.properties).length > 0

    const outsidePosition = style('outside-position')
    switch (outsidePosition) {
      case 'auto':
        this.automaticSide = true
        this.outsideOrientation = automaticOrientation(node, graph)
        break

      default:
        this.outsideOrientation = orientationFromName(outsidePosition)
    }

    if (hasIcon) {
      switch (iconPosition) {
        case 'inside':
          this.insideComponents.push(this.icon = new NodeIconInside('node-icon-image', editing, style, imageCache))
          break;
        default:
          this.outsideComponents.push(this.icon = new IconOutside('node-icon-image', this.outsideOrientation, editing, style, imageCache))
      }
    }

    if (hasCaption) {
      switch (captionPosition) {
        case 'inside':
          if ((hasLabels && labelPosition === 'inside') ||
            (hasProperties && propertyPosition === 'inside') ||
            (hasIcon && iconPosition === 'inside')) {
            this.insideComponents.push(this.caption =
              new NodeCaptionInsideNode(caption, editing, style, measureTextContext))
          } else {
            this.internalScaleFactor = bisect((factor) => {
              this.caption = new NodeCaptionFillNode(caption, this.fitRadius / factor, editing, style, measureTextContext)
              return this.caption.contentsFit
            }, 1, 1e-6)
            this.insideComponents.push(this.caption)
          }
          break
        default:
          this.outsideComponents.push(this.caption = new NodeCaptionOutsideNode(
            caption, this.outsideOrientation, editing, style, measureTextContext))
          break
      }
    }

    // The labels of an individual in RDF are its types, which stay visible while the caption is edited
    const labelsEditing = editing && !isRdf(graph)
    if (hasLabels) {
      switch (labelPosition) {
        case 'inside':
          this.insideComponents.push(this.labels = new NodeLabelsInsideNode(
            node.labels, labelsEditing, style, measureTextContext))
          break

        default:
          this.outsideComponents.push(this.labels = new NodeLabelsOutsideNode(
            node.labels, this.outsideOrientation, labelsEditing, style, measureTextContext))
      }
    }

    if (hasProperties) {
      switch (propertyPosition) {
        case 'inside':
          this.insideComponents.push(this.properties = new NodePropertiesInside(
            node.properties, editing, style, measureTextContext, keyText))
          break

        default:
          this.outsideComponents.push(this.properties = new PropertiesOutside(
            node.properties, this.outsideOrientation, editing, style, measureTextContext, keyText))
      }
    }

    if (this.internalScaleFactor === undefined) {
      this.internalVerticalOffset = -this.insideComponents.totalHeight() / 2
      this.internalScaleFactor = this.insideComponents.everythingFits(this.internalVerticalOffset, this.fitRadius) ?
        1 : this.insideComponents.scaleToFit(this.internalVerticalOffset, this.fitRadius)
    }

    const outsideVerticalOffset = (() => {
      const height = this.outsideComponents.totalHeight()
      switch (this.outsideOrientation.vertical) {
        case 'top':
          return -height
        case 'center':
          return -height / 2
        case 'bottom':
          return 0
      }
    })()
    this.outsideOffset = new Vector(1, 0)
      .rotate(this.outsideOrientation.angle)
      .scale(this.outsideComponentRadius)
      .plus(new Vector(0, outsideVerticalOffset))
  }

  // The same as a new VisualNode for the moved node, but with the measured text.
  // The graph may differ from the one given at creation in positions only.
  movedTo(node, graph) {
    const placed = visualNode => Object.assign(Object.create(VisualNode.prototype), visualNode, {
      node,
      background: visualNode.background.movedTo(node.position)
    })

    if (!this.automaticSide || this.outsideComponents.isEmpty()) {
      return placed(this)
    }
    const { name } = automaticOrientation(node, graph)
    if (name === this.outsideOrientation.name) {
      return placed(this)
    }
    this.onOtherSides = this.onOtherSides || {}
    if (!this.onOtherSides[name]) {
      this.onOtherSides[name] = new VisualNode(
        node, graph, this.selected, this.editing, this.measureTextContext, this.imageCache)
    }
    return placed(this.onOtherSides[name])
  }

  get id() {
    return this.node.id
  }

  get position() {
    return this.node.position
  }

  get status() {
    return this.node.status
  }

  get superNodeId() {
    return this.node.superNodeId
  }

  get type() {
    return this.node.type
  }

  get initialPositions() {
    return this.node.initialPositions
  }

  draw(ctx) {
    if (this.status === 'combined') {
      return
    }

    ctx.save('node')

    if (this.selected) {
      this.background.drawSelectionIndicator(ctx)

      ctx.save()
      ctx.translate(...this.position.xy)
      ctx.translate(...this.outsideOffset.dxdy)

      this.outsideComponents.drawSelectionIndicator(ctx)

      ctx.restore()
    }

    this.background.draw(ctx)

    ctx.save()
    ctx.translate(...this.position.xy)

    ctx.save()
    ctx.scale(this.internalScaleFactor);
    ctx.translate(0, this.internalVerticalOffset);

    this.insideComponents.draw(ctx)

    ctx.restore()

    ctx.save()
    ctx.translate(...this.outsideOffset.dxdy)

    this.outsideComponents.draw(ctx)

    ctx.restore()

    ctx.restore()
    ctx.restore()
  }

  boundingBox() {
    let box = new BoundingBox(
      this.position.x - this.shape.halfWidth,
      this.position.x + this.shape.halfWidth,
      this.position.y - this.shape.halfHeight,
      this.position.y + this.shape.halfHeight
    )

    if (this.outsideComponents.isEmpty()) {
      return box
    }

    return box.combine(this.outsideComponents.boundingBox()
      .translate(this.position.vectorFromOrigin())
      .translate(this.outsideOffset))
  }

  // Less than `radius` inside the shape. For a circle, the distance to the centre.
  distanceFrom(point) {
    const localPoint = point.translate(this.position.vectorFromOrigin().invert())
    const outsidePoint = localPoint.translate(this.outsideOffset.invert())
    return Math.min(
      this.shape.distance(this.position.vectorFrom(point)) + this.radius,
      this.outsideComponents.distanceFrom(outsidePoint)
    )
  }
}