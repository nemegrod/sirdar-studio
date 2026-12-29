import {getStyleSelector} from "../selectors/style";
import {adaptForBackground} from "./backgroundColorAdaption";
import {selectionBorder} from "../model/colors";
import {isRdf} from "../model/rdf/notation";
import {isTypeArrow} from "../model/rdf/layers";

// Each side of an open head makes 30 degrees with the shaft
const openHeadHalfAngle = Math.PI / 6

// An rdf:type arrow: dashed, half as wide, with an open head at the class
const typeArrowDimensions = arrowWidth => {
  const width = arrowWidth / 2
  const headWidth = arrowWidth + 6 * Math.sqrt(arrowWidth)
  const sideLength = headWidth / (2 * Math.tan(openHeadHalfAngle))
  // How far the mitred point reaches beyond the vertex of the two sides
  const point = width / (2 * Math.sin(openHeadHalfAngle))
  return {
    arrowWidth: width,
    hasArrowHead: true,
    headWidth,
    headHeight: sideLength + point,
    // headHeight - chinHeight is where the shaft ends: at the vertex
    chinHeight: sideLength,
    dash: [4 * width, 3 * width],
    openHead: true
  }
}

export const relationshipArrowDimensions = (resolvedRelationship, graph, leftNode) => {
  const style = styleKey => getStyleSelector(resolvedRelationship.relationship, styleKey)(graph)
  const marginStart = style('margin-start')
  const marginEnd = style('margin-end')
  // From the centre of a node to where the arrow starts or ends, in the direction from that centre
  const startReach = angle => resolvedRelationship.from.shape.reach(angle, marginStart)
  const endReach = angle => resolvedRelationship.to.shape.reach(angle, marginEnd)
  const arrowWidth = style('arrow-width')
  const arrowColor = style('arrow-color')
  const selectionColor = adaptForBackground(selectionBorder, style)

  let hasArrowHead = false
  let headWidth = 0
  let headHeight = 0
  let chinHeight = 0

  const directionality = style('directionality')
  if (directionality === 'directed') {
    hasArrowHead = true
    headWidth = arrowWidth + 6 * Math.sqrt(arrowWidth)
    headHeight = headWidth * 1.5
    chinHeight = headHeight / 10
  }

  const separation = style('margin-peer')
  const leftToRight = resolvedRelationship.from === leftNode

  return {
    startReach,
    endReach,
    arrowWidth,
    arrowColor,
    selectionColor,
    hasArrowHead,
    headWidth,
    headHeight,
    chinHeight,
    separation,
    leftToRight,
    // Not for LPG, whose SVG export stays as it is
    ...(isRdf(graph) && {unfilledShaft: true}),
    ...(isTypeRelationship(resolvedRelationship, graph) && typeArrowDimensions(arrowWidth))
  }
}

const isTypeRelationship = ({from, to}, graph) => isRdf(graph) && isTypeArrow(from.node, to.node)
