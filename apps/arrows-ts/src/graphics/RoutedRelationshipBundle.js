import {ParallelArrow} from "./ParallelArrow";
import {normalStraightArrow, StraightArrow} from "./StraightArrow";
import {VisualRelationship} from "./VisualRelationship";
import {relationshipEditing} from "../model/selection";
import {BalloonArrow} from "./BalloonArrow";
import {neighbourPositions} from "../model/Graph";
import {clockwiseAngularSpace} from "./utils/clockwiseAngularSpace";
import {normaliseAngle} from "./utils/angles";
import {ElbowArrow} from "./ElbowArrow";
import {RectilinearArrow} from "./RectilinearArrow";
import {relationshipArrowDimensions} from "./arrowDimensions";
import {combineBoundingBoxes} from "./utils/BoundingBox";

export class RoutedRelationshipBundle {
  constructor(relationships, graph, selection, measureTextContext, imageCache) {
    const arrows = []

    const leftNode = relationships[0].from
    const rightNode = relationships[0].to

    const arrowDimensions = relationships.map(relationship => relationshipArrowDimensions(relationship, graph, leftNode))

    const maxLeftHeadHeight = Math.max(...arrowDimensions.map(arrow => arrow.leftToRight ? 0 : arrow.headHeight))
    const maxRightHeadHeight = Math.max(...arrowDimensions.map(arrow => arrow.leftToRight ? arrow.headHeight : 0))
    const relationshipSeparation = Math.max(...arrowDimensions.map(arrow => arrow.separation))

    if (relationships[0].startAttachment || relationships[0].endAttachment) {
      if (relationships[0].startAttachment && relationships[0].endAttachment) {
        for (let i = 0; i < relationships.length; i++) {
          const dimensions = arrowDimensions[i]
          const relationship = relationships[i]

          arrows[i] = new RectilinearArrow(
            relationship.from.position,
            relationship.to.position,
            dimensions.startReach,
            dimensions.endReach,
            relationship.startAttachment,
            relationship.endAttachment,
            dimensions
          )
        }
      } else {
        for (let i = 0; i < relationships.length; i++) {
          const dimensions = arrowDimensions[i]
          const relationship = relationships[i]

          arrows[i] = new ElbowArrow(
            relationship.from.position,
            relationship.to.position,
            dimensions.startReach,
            dimensions.endReach,
            relationship.startAttachment,
            relationship.endAttachment,
            dimensions
          )
        }
      }
    } else if (leftNode === rightNode) {
      const selfNode = leftNode
      const neighbourAngles = neighbourPositions(selfNode, graph).map(position => position.vectorFrom(selfNode.position).angle())
      const biggestAngularSpace = clockwiseAngularSpace(neighbourAngles)
      const angularSeparation = biggestAngularSpace.gap / (relationships.length + Math.sign(neighbourAngles.length))

      for (let i = 0; i < relationships.length; i++) {
        const dimensions = arrowDimensions[i]
        const angle = normaliseAngle(biggestAngularSpace.start + (i + 1) * angularSeparation)

        arrows[i] = new BalloonArrow(
          selfNode.position,
          dimensions.startReach,
          angle,
          relationshipSeparation,
          // Follows the size setting, not the height of a table
          dimensions.startReach(angle) + 3 * dimensions.startReach(0),
          40,
          dimensions
        )
      }
    } else {
      const firstDisplacement = -(relationships.length - 1) * relationshipSeparation / 2
      const middleRelationshipIndex = (relationships.length - 1) / 2;

      const angle = rightNode.position.vectorFrom(leftNode.position).angle()
      const leftEnds = arrowDimensions.map(arrow => arrow.leftToRight ?
        { reach: arrow.startReach, headHeight: 0 } : { reach: arrow.endReach, headHeight: arrow.headHeight })
      const rightEnds = arrowDimensions.map(arrow => arrow.leftToRight ?
        { reach: arrow.endReach, headHeight: arrow.headHeight } : { reach: arrow.startReach, headHeight: 0 })
      const leftRadius = Math.max(...leftEnds.map(end => end.reach(angle)))
      const rightRadius = Math.max(...rightEnds.map(end => end.reach(angle + Math.PI)))

      // The edge of a table can be farther away in the deflected direction than along the line between the
      // nodes, and the arrow would then bend back
      const tightenForShape = (tightening, node, ends, radius, angleAt) => {
        const bendsBack = ({ reach, headHeight }, i) => {
          const displacement = firstDisplacement + i * relationshipSeparation
          const deflection = displacement * tightening / radius
          return (reach(angleAt(deflection)) + headHeight) * Math.abs(Math.sin(deflection)) > Math.abs(displacement)
        }
        while (!node.shape.isCircle && ends.some(bendsBack)) {
          tightening *= 0.8
        }
        return tightening
      }

      const maxDeflection = Math.PI / 2
      let leftTightening = 0.6
      if (relationshipSeparation * (relationships.length - 1) * leftTightening / leftRadius > maxDeflection) {
        leftTightening = maxDeflection * leftRadius / (relationshipSeparation * (relationships.length - 1))
      }
      if ((leftRadius + maxLeftHeadHeight) * Math.sin(leftTightening * -firstDisplacement / leftRadius) > -firstDisplacement) {
        leftTightening = Math.asin(firstDisplacement / (leftRadius + maxLeftHeadHeight)) * leftRadius / firstDisplacement
      }

      leftTightening = tightenForShape(leftTightening, leftNode, leftEnds, leftRadius, deflection => angle + deflection)

      let rightTightening = 0.6
      if (relationshipSeparation * (relationships.length - 1) * rightTightening / rightRadius > maxDeflection) {
        rightTightening = maxDeflection * rightRadius / (relationshipSeparation * (relationships.length - 1))
      }
      if ((rightRadius + maxRightHeadHeight) * Math.sin(rightTightening * -firstDisplacement / rightRadius) > -firstDisplacement) {
        rightTightening = Math.asin(firstDisplacement / (rightRadius + maxRightHeadHeight)) * rightRadius / firstDisplacement
      }

      rightTightening = tightenForShape(rightTightening, rightNode, rightEnds, rightRadius, deflection => angle + Math.PI - deflection)

      let possibleToDrawParallelArrows = true

      for (let i = 0; i < relationships.length; i++) {
        const relationship = relationships[i]
        const dimensions = arrowDimensions[i]

        if (i === middleRelationshipIndex) {
          arrows[i] = normalStraightArrow(
            relationship.from.position,
            relationship.to.position,
            dimensions.startReach,
            dimensions.endReach,
            dimensions
          )
        } else {
          const displacement = (firstDisplacement + i * relationshipSeparation) * (dimensions.leftToRight ? 1 : -1)
          const arrow = new ParallelArrow(
            relationship.from.position,
            relationship.to.position,
            dimensions.startReach,
            dimensions.endReach,
            displacement * (dimensions.leftToRight ? leftTightening / leftRadius : rightTightening / rightRadius),
            displacement * (dimensions.leftToRight ? rightTightening / rightRadius : leftTightening / leftRadius),
            displacement,
            40,
            dimensions
          )
          possibleToDrawParallelArrows &= arrow.drawArcs
          arrows[i] = arrow
        }
      }

      if (!possibleToDrawParallelArrows) {
        for (let i = 0; i < arrows.length; i++) {
          if (i !== middleRelationshipIndex) {
            const parallelArrow = arrows[i]
            arrows[i] = new StraightArrow(
              parallelArrow.startCentre,
              parallelArrow.endCentre,
              parallelArrow.startAttach,
              parallelArrow.endAttach,
              arrowDimensions[i]
            )
          }
        }
      }
    }

    this.routedRelationships = []
    for (let i = 0; i < relationships.length; i++) {
      const relationship = relationships[i]

      this.routedRelationships.push(new VisualRelationship(
        relationship, graph, arrows[i], relationshipEditing(selection, relationship.id), measureTextContext, imageCache
      ))
    }
  }

  boundingBox() {
    return combineBoundingBoxes(this.routedRelationships
      .map(routedRelationship => routedRelationship.boundingBox()))
  }

  draw(ctx) {
    this.routedRelationships.forEach(routedRelationship => {
      routedRelationship.draw(ctx)
    })
  }
}
