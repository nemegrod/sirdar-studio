import {angleTolerance, snapTolerance, snapToNeighbourDistancesAndAngles} from "./geometricSnapping";
import {idsMatch, nextAvailableId, nextId} from "../model/Id";
import {average, Point} from "../model/Point";
import {Vector} from "../model/Vector";
import {calculateBoundingBox} from "../graphics/utils/geometryUtils";
import {getPresentGraph, getShownGraph, getVisualGraph} from "../selectors";
import {
  nodeSelected,
  selectedNodeIdMap, selectedNodeIds, selectedNodes,
  selectedRelationshipIdMap, selectedRelationshipIds, selectedRelationships
} from "../model/selection";
import {defaultNodeRadius, defaultRelationshipLength} from "../graphics/constants";
import BoundingBox from "../graphics/utils/BoundingBox";
import {translate} from "../model/Node";
import {canvasPadding, computeCanvasSize} from "../model/applicationLayout";
import {placeInView} from "../model/placeInView";
import {lockHandleDragType} from "./mouse";
import {CircleGuide} from "../model/guides/CircleGuide";
import {LineGuide} from "../model/guides/LineGuide";
import {HandleGuide} from "../model/guides/HandleGuide";
import {Guides} from "../model/guides/guides";
import {isRdf} from "../model/rdf/notation";
import {isTypeArrow, ONTOLOGY} from "../model/rdf/layers";
import {withClassStyles} from "../model/rdf/classStyle";
import {nodeShape} from "../model/rdf/classTable";
import {withImportedContent} from "../model/rdf/importedContent";
import {hiddenDeletedWith} from "../model/rdf/hidden";
import {withoutUntouched} from "../model/rdf/nodeNames";
import {subClassOf} from "../model/rdf/predicates";
import {openQuickPickAfterGesture} from "./quickPick";

const activeLayer = (state) => isRdf(getPresentGraph(state)) ? {layer: state.rdfLayers.active} : {}

const nodeWithId = (graph, id) => graph.nodes.find(node => idsMatch(node.id, id))

// The same key for both directions of a type arrow; null for any other arrow
const typeKey = (graph, fromId, toId) => {
  const from = nodeWithId(graph, fromId)
  const to = nodeWithId(graph, toId)
  if (!isRdf(graph) || !from || !to || !isTypeArrow(from, to)) return null
  return JSON.stringify(from.layer === ONTOLOGY ? [toId, fromId] : [fromId, toId])
}

const existingTypeKeys = (graph) => new Set(
  graph.relationships.map(({fromId, toId}) => typeKey(graph, fromId, toId)).filter(key => key)
)

const positionInView = (state) => {
  const {viewTransformation, applicationLayout} = state
  const {width, height} = computeCanvasSize(applicationLayout)
  const topLeft = viewTransformation.inverse(new Point(canvasPadding, canvasPadding))
  const bottomRight = viewTransformation.inverse(new Point(width - canvasPadding, height - canvasPadding))
  const newNode = {...activeLayer(state), properties: {}, style: {}}

  return placeInView({
    nodes: Object.values(getVisualGraph(state).nodes),
    shape: nodeShape(newNode, getPresentGraph(state)),
    area: new BoundingBox(topLeft.x, bottomRight.x, topLeft.y, bottomRight.y)
  })
}

// The nearest place along the axis where the new node lies 20 clear of every other
const beyondShapes = (graph, newNode, dimension) => {
  const half = (node, styledGraph) => {
    const shape = nodeShape(node, styledGraph)
    return dimension === 'x' ? shape.halfWidth : shape.halfHeight
  }
  const styledGraph = withClassStyles(graph)
  const outermost = Math.max(...styledGraph.nodes.map(node => node.position[dimension] + half(node, styledGraph)))
  return outermost + 20 + half(newNode, graph)
}

export const createNode = () => (dispatch, getState) => {
  let newNodePosition = new Point(0, 0)
  const graph = getPresentGraph(getState())
  if (getState().viewPlacement.byUser) {
    newNodePosition = positionInView(getState())
  } else if (graph.nodes.length > 0) {
    const ranges = ['x', 'y'].map(dimension => {
      const coordinates = graph.nodes.map(node => node.position[dimension])
      const min = Math.min(...coordinates)
      const max = Math.max(...coordinates)
      const spread = max - min
      return {
        dimension,
        min,
        max,
        spread
      }
    }).sort((a, b) => b.spread - a.spread)
    newNodePosition[ranges[0].dimension] = ranges[0].min
    newNodePosition[ranges[1].dimension] = ranges[1].max + defaultRelationshipLength + defaultNodeRadius * 2
    if (isRdf(graph) && graph.rdf.classTables) {
      // A table with many rows reaches further than the fixed distance
      const dimension = ranges[1].dimension
      newNodePosition[dimension] = Math.max(
        newNodePosition[dimension],
        beyondShapes(graph, {...activeLayer(getState()), properties: {}, style: {}}, dimension)
      )
    }
  }

  dispatch({
    category: 'GRAPH',
    type: 'CREATE_NODE',
    newNodeId: nextAvailableId(getPresentGraph(getState()).nodes),
    newNodePosition,
    caption: '',
    style: {},
    ...activeLayer(getState())
  })
}

export const createNodesAndRelationships = (sourceNodeIds, targetNodeDisplacement) => (dispatch, getState) => {
  const graph = getPresentGraph(getState())

  const newRelationshipIds = []
  const targetNodeIds = []
  let newRelationshipId = nextAvailableId(graph.relationships)
  let targetNodeId = nextAvailableId(graph.nodes)

  const targetNodePositions = []

  sourceNodeIds.forEach((sourceNodeId) => {
    newRelationshipIds.push(newRelationshipId)
    targetNodeIds.push(targetNodeId)

    newRelationshipId = nextId(newRelationshipId)
    targetNodeId = nextId(targetNodeId)

    const sourceNodePosition = graph.nodes.find(node => node.id === sourceNodeId).position
    targetNodePositions.push(sourceNodePosition.translate(targetNodeDisplacement))
  })

  dispatch({
    category: 'GRAPH',
    type: 'CREATE_NODES_AND_RELATIONSHIPS',
    sourceNodeIds,
    newRelationshipIds,
    targetNodeIds,
    targetNodePositions,
    caption: '',
    style: {},
    ...activeLayer(getState())
  })
  // With Ontology active, an arrow that is not a type goes from a class to a new class
  const newClass = getState().rdfLayers.active === ONTOLOGY
  dispatch(openQuickPickAfterGesture(newRelationshipIds, sourceNodeIds[0], newClass))
}

const addArrows = (type, sourceNodeIds, targetNodeIds, relationshipType) => (dispatch, getState) => {
  const draggedNodeId = sourceNodeIds[0]
  const graph = getPresentGraph(getState())
  if (isRdf(graph)) {
    const typeKeys = existingTypeKeys(graph)
    const isNew = sourceNodeIds.map((sourceNodeId, i) => {
      const key = typeKey(graph, sourceNodeId, targetNodeIds[i])
      if (!key) return true
      if (typeKeys.has(key)) return false
      typeKeys.add(key)
      return true
    })
    if (!isNew.includes(true)) return
    sourceNodeIds = sourceNodeIds.filter((_, i) => isNew[i])
    targetNodeIds = targetNodeIds.filter((_, i) => isNew[i])
  }

  const newRelationshipIds = []
  let newRelationshipId = nextAvailableId(graph.relationships)
  sourceNodeIds.forEach(() => {
    newRelationshipIds.push(newRelationshipId)
    newRelationshipId = nextId(newRelationshipId)
  })

  dispatch({
    category: 'GRAPH',
    type,
    sourceNodeIds,
    newRelationshipIds,
    targetNodeIds,
    ...(relationshipType && {relationshipType})
  })
  if (type === 'CONNECT_NODES') {
    dispatch(openQuickPickAfterGesture(newRelationshipIds, draggedNodeId, false))
  }
}

export const connectNodes = (sourceNodeIds, targetNodeIds) =>
  addArrows('CONNECT_NODES', sourceNodeIds, targetNodeIds)

export const addTypes = (sourceNodeIds, targetNodeIds) =>
  addArrows('ADD_TYPES', sourceNodeIds, targetNodeIds)

export const addSuperclass = (classId, superclassId) =>
  addArrows('ADD_TYPES', [classId], [superclassId], subClassOf)

export const removeTypes = (relationshipIdMap) => ({
  category: 'GRAPH',
  type: 'REMOVE_TYPES',
  relationshipIdMap
})

export const setBaseIri = (baseIri) => ({
  category: 'GRAPH',
  type: 'SET_BASE_IRI',
  baseIri
})

export const setPrefix = (oldPrefix, prefix, namespace) => ({
  category: 'GRAPH',
  type: 'SET_PREFIX',
  oldPrefix,
  prefix,
  namespace
})

export const removePrefix = (prefix) => ({
  category: 'GRAPH',
  type: 'REMOVE_PREFIX',
  prefix
})

export const setObjectProperty = (name, settings) => ({
  category: 'GRAPH',
  type: 'SET_OBJECT_PROPERTY',
  name,
  settings
})

export const tryMoveHandle = ({dragType, corner, initialNodePositions, initialMousePosition, newMousePosition}) => {
  function applyScale(vector, viewTransformation, dispatch, mouse) {
    const maxDiameter = Math.max(...initialNodePositions.map(entry => entry.radius)) * 2

    const dimensions = ['x', 'y']
    const ranges = {}

    const choose = (mode, min, max, other) => {
      switch (mode) {
        case 'min':
          return min
        case 'max':
          return max
        default:
          return other
      }
    }

    dimensions.forEach(dimension => {
      const coordinates = initialNodePositions.map(entry => entry.position[dimension])
      const min = Math.min(...coordinates)
      const max = Math.max(...coordinates)
      const oldSpread = max - min
      let newSpread = choose(
        corner[dimension],
        oldSpread - vector['d' + dimension],
        oldSpread + vector['d' + dimension],
        oldSpread
      )
      if (newSpread < 0) {
        if (newSpread < -maxDiameter) {
          newSpread += maxDiameter
        } else {
          newSpread = 0
        }
      }
      ranges[dimension] = {
        min,
        max,
        oldSpread,
        newSpread
      }
    })
    const snapRatios = [-1, 1]
    if (corner.x !== 'mid' && corner.y !== 'mid') {
      let ratio = Math.max(...dimensions.map(dimension => {
        const range = ranges[dimension]
        return range.newSpread / range.oldSpread;
      }))
      let smallestSpread = Math.min(...dimensions.map(dimension => ranges[dimension].oldSpread))
      snapRatios.forEach(snapRatio => {
        if (Math.abs(ratio - snapRatio) * smallestSpread < snapTolerance) {
          ratio = snapRatio
        }
      })
      dimensions.forEach(dimension => {
        const range = ranges[dimension]
        range.newSpread = range.oldSpread * ratio;
      })
    } else {
      dimensions.forEach(dimension => {
        const range = ranges[dimension]
        let ratio = range.newSpread / range.oldSpread
        snapRatios.forEach(snapRatio => {
          if (Math.abs(ratio - snapRatio) * range.oldSpread < snapTolerance) {
            ratio = snapRatio
          }
        })
        range.newSpread = range.oldSpread * ratio;
      })
    }

    const coordinate = (position, dimension) => {
      const original = position[dimension]
      const range = ranges[dimension]
      switch (corner[dimension]) {
        case 'min':
          return range.max - (range.max - original) * range.newSpread / range.oldSpread
        case 'max':
          return range.min + (original - range.min) * range.newSpread / range.oldSpread
        default:
          return original
      }
    }

    const nodePositions = initialNodePositions.map(entry => {
      return {
        nodeId: entry.nodeId,
        position: new Point(
          coordinate(entry.position, 'x'),
          coordinate(entry.position, 'y')
        )
      }
    })

    const guidelines = []
    guidelines.push(new HandleGuide(viewTransformation.inverse(newMousePosition)))
    dimensions.forEach(dimension => {
      if (corner[dimension] !== 'mid') {
        const range = ranges[dimension]
        const guideline = {}
        guideline.type = dimension === 'x' ? 'VERTICAL' : 'HORIZONTAL'
        guideline[dimension] = corner[dimension] === 'min' ? range.max : range.min
        guidelines.push(guideline)
      }
    })

    dispatch(moveNodes(initialMousePosition, newMousePosition || mouse.mousePosition, nodePositions, new Guides(guidelines)))
  }

  function applyRotation(viewTransformation, dispatch, mouse) {

    const center = average(initialNodePositions.map(entry => entry.position))
    const initialOffset = viewTransformation.inverse(initialMousePosition).vectorFrom(center)
    const radius = initialOffset.distance()
    const guidelines = []
    guidelines.push(new CircleGuide(center, radius, newMousePosition))

    const initialAngle = initialOffset.angle()
    let newAngle = viewTransformation.inverse(newMousePosition).vectorFrom(center).angle()
    let rotationAngle = newAngle - initialAngle
    const snappedAngle = Math.round(rotationAngle / angleTolerance) * angleTolerance
    const snapError = Math.abs(rotationAngle - snappedAngle)
    if (snapError < Math.PI / 20) {
      rotationAngle = snappedAngle
      newAngle = initialAngle + rotationAngle
      guidelines.push(new LineGuide(center, initialAngle, newMousePosition))
      guidelines.push(new LineGuide(center, newAngle, newMousePosition))
    }
    guidelines.push(new HandleGuide(center.translate(initialOffset.rotate(rotationAngle))))

    const nodePositions = initialNodePositions.map(entry => {
      return {
        nodeId: entry.nodeId,
        position: center.translate(entry.position.vectorFrom(center).rotate(rotationAngle))
      }
    })

    const guides = new Guides(guidelines)

    dispatch(moveNodes(initialMousePosition, newMousePosition || mouse.mousePosition, nodePositions, guides))
  }

  return function (dispatch, getState) {
    const { viewTransformation, mouse } = getState()

    const mouseVector = newMousePosition.vectorFrom(initialMousePosition).scale(1 / viewTransformation.scale)

    let mode = dragType
    if (mode === 'HANDLE') {
      const center = average(initialNodePositions.map(entry => entry.position))
      const centerVector = viewTransformation.inverse(initialMousePosition).vectorFrom(center)

      if (Math.abs(centerVector.unit().dot(mouseVector.unit())) < 0.5) {
        mode = 'HANDLE_ROTATE'
      } else {
        mode = 'HANDLE_SCALE'
      }

      if (mouseVector.distance() > 20) {
        dispatch(lockHandleDragType(mode))
      }
    }

    switch (mode) {
      case 'HANDLE_ROTATE':
        applyRotation(viewTransformation, dispatch, mouse)
        break

      case 'HANDLE_SCALE':
        applyScale(mouseVector, viewTransformation, dispatch, mouse)
        break
    }
  }
}

export const tryMoveNode = ({ nodeId, oldMousePosition, newMousePosition, forcedNodePosition }) => {
  return function (dispatch, getState) {
    const state = getState()
    const { viewTransformation, mouse } = state
    const visualGraph = getVisualGraph(state)
    const graph = visualGraph.graph
    const visualNode = visualGraph.nodes[nodeId]
    let naturalPosition
    const otherSelectedNodes = selectedNodeIds(state.selection).filter((selectedNodeId) => selectedNodeId !== nodeId)
    const activelyMovedNode = graph.nodes.find((node) => idsMatch(node.id, nodeId))

    if (forcedNodePosition) {
      naturalPosition = forcedNodePosition
    } else {
      const vector = newMousePosition.vectorFrom(oldMousePosition).scale(1 / viewTransformation.scale)
      let currentPosition = getState().guides.naturalPosition || activelyMovedNode.position

      naturalPosition = currentPosition.translate(vector)
    }

    let snaps = snapToNeighbourDistancesAndAngles(graph, nodeId, naturalPosition, otherSelectedNodes)
    let guides = new Guides()
    let newPosition = naturalPosition
    if (snaps.snapped) {
      guides = new Guides(snaps.guidelines, naturalPosition, visualNode.shape)
      newPosition = snaps.snappedPosition
    }
    const delta = newPosition.vectorFrom(activelyMovedNode.position)
    const nodePositions = [{
      nodeId,
      position: newPosition
    }]
    otherSelectedNodes.forEach((otherNodeId) => {
      nodePositions.push({
        nodeId: otherNodeId,
        position: graph.nodes.find((node) => idsMatch(node.id, otherNodeId)).position.translate(delta)
      })
    })

    dispatch(moveNodes(oldMousePosition, newMousePosition || mouse.mousePosition, nodePositions, guides))
  }
}

export const moveNodes = (oldMousePosition, newMousePosition, nodePositions, guides, autoGenerated) => {
  return {
    category: 'GRAPH',
    type: 'MOVE_NODES',
    oldMousePosition,
    newMousePosition,
    nodePositions,
    guides,
    autoGenerated
  }
}

export const moveNodesEndDrag = (nodePositions) => {
  return {
    category: 'GRAPH',
    type: 'MOVE_NODES_END_DRAG',
    nodePositions
  }
}

// Only an RDF diagram has a language
export const setNodeCaption = (selection, caption, language) => ({
  category: 'GRAPH',
  type: 'SET_NODE_CAPTION',
  selection,
  caption,
  ...(language !== undefined && {language})
})

export const removeFirstLabel = (nodeId) => ({
  category: 'GRAPH',
  type: 'REMOVE_FIRST_LABEL',
  nodeId
})

// The IRI and the language of a node in an RDF diagram (LLD 5.13)
export const setNodeIri = (nodeId, iri) => ({
  category: 'GRAPH',
  type: 'SET_NODE_IRI',
  nodeId,
  iri
})

export const setLabelLanguage = (nodeId, language) => ({
  category: 'GRAPH',
  type: 'SET_LABEL_LANGUAGE',
  nodeId,
  language
})

export const addLabel = (selection, label) => ({
  category: 'GRAPH',
  type: 'ADD_LABEL',
  selection,
  label
})

export const addLabels = (nodeLabels) => ({
  category: 'GRAPH',
  type: 'ADD_LABELS',
  nodeLabels
})

export const renameLabel = (selection, oldLabel, newLabel) => ({
  category: 'GRAPH',
  type: 'RENAME_LABEL',
  selection,
  oldLabel,
  newLabel
})

export const removeLabel = (selection, label) => ({
  category: 'GRAPH',
  type: 'REMOVE_LABEL',
  selection,
  label
})

export const mergeOnPropertyValues = (selection, propertyKey) => {
  return function (dispatch, getState) {
    const state = getState()
    const graph = getPresentGraph(state)
    const mergeSpecs = selectedNodes(graph, selection).reduce((result, node) => {
      const propertyValue = node.properties[propertyKey]
      let spec = result.find(spec => spec.propertyValue === propertyValue && spec.layer === node.layer)
      if (spec) {
        spec.purgedNodeIds.push(node.id)
        spec.positions.push(node.position)
      } else {
        spec = {
          propertyValue,
          layer: node.layer,
          survivingNodeId: node.id,
          purgedNodeIds: [],
          positions: [node.position]
        }
        result.push(spec)
      }
      return result
    }, [])
    for (const spec of mergeSpecs) {
      spec.position = average(spec.positions)
    }
    dispatch({
      category: 'GRAPH',
      type: 'MERGE_NODES',
      mergeSpecs
    })
  }
}

export const mergeNodes = (selection) => {
  return function (dispatch, getState) {
    const state = getState()
    const graph = getPresentGraph(state)
    const nodes = selectedNodes(graph, selection)
    if (nodes.length < 1 || nodes.some(node => node.layer !== nodes[0].layer)) {
      return
    }
    const spec = {
      survivingNodeId: nodes[0].id,
      purgedNodeIds: nodes.slice(1).map(node => node.id),
      position: average(nodes.map(node => node.position))
    }
    dispatch({
      category: 'GRAPH',
      type: 'MERGE_NODES',
      mergeSpecs: [spec]
    })
  }
}

export const renameProperty = (selection, oldPropertyKey, newPropertyKey) => ({
  category: 'GRAPH',
  type: 'RENAME_PROPERTY',
  selection,
  oldPropertyKey,
  newPropertyKey
})

export const setProperty = (selection, key, value) => ({
  category: 'GRAPH',
  type: 'SET_PROPERTY',
  selection,
  key,
  value
})

export const setPropertyValues = (key, nodePropertyValues) => ({
  category: 'GRAPH',
  type: 'SET_PROPERTY_VALUES',
  key,
  nodePropertyValues
})

export const setArrowsProperty = (selection, key, value) => ({
  category: 'GRAPH',
  type: 'SET_ARROWS_PROPERTY',
  selection,
  key,
  value
})

export const removeProperty = (selection, key) => ({
  category: 'GRAPH',
  type: 'REMOVE_PROPERTY',
  selection,
  key
})

export const removeArrowsProperty = (selection, key) => ({
  category: 'GRAPH',
  type: 'REMOVE_ARROWS_PROPERTY',
  selection,
  key
})

export const setGraphStyle = (key, value) => ({
  category: 'GRAPH',
  type: 'SET_GRAPH_STYLE',
  key,
  value
})

export const setGraphStyles = (style, classTables) => ({
  category: 'GRAPH',
  type: 'SET_GRAPH_STYLES',
  style,
  classTables
})

export const setRelationshipType = (selection, relationshipType) => ({
  category: 'GRAPH',
  type: 'SET_RELATIONSHIP_TYPE',
  selection,
  relationshipType
})

export const duplicateNodesAndRelationships = (nodeIdMap, relationshipIdMap) => ({
  category: 'GRAPH',
  type: 'DUPLICATE_NODES_AND_RELATIONSHIPS',
  nodeIdMap,
  relationshipIdMap
})

export const deleteNodesAndRelationships = (nodeIdMap, relationshipIdMap) => ({
  category: 'GRAPH',
  type: 'DELETE_NODES_AND_RELATIONSHIPS',
  nodeIdMap,
  relationshipIdMap
})

// The hidden content of one node, or of the whole diagram for null
export const removeHiddenContent = (nodeId) => ({
  category: 'GRAPH',
  type: 'REMOVE_HIDDEN_CONTENT',
  nodeId
})

export const deleteSelection = () => {
  return function (dispatch, getState) {
    const selection = getState().selection
    // Otherwise a key press with nothing selected would be a change: an empty
    // undo step, and the end of the message about the latest deletion
    if (selection.entities.length === 0) return

    const relationships = getPresentGraph(getState()).relationships

    const nodeIdMap = selectedNodeIdMap(selection)
    const relationshipIdMap = selectedRelationshipIdMap(selection)

    relationships.forEach(relationship => {
      if (!relationshipIdMap[relationship.id] && (nodeIdMap[relationship.fromId] || nodeIdMap[relationship.toId])) {
        relationshipIdMap[relationship.id] = true
      }
    })

    const graph = getPresentGraph(getState())
    // What the message about the deletion states
    const deletedHiddenStatements = isRdf(graph)
      ? hiddenDeletedWith(graph, Object.keys(nodeIdMap)).length
      : 0

    dispatch({
      ...deleteNodesAndRelationships(nodeIdMap, relationshipIdMap),
      ...(deletedHiddenStatements > 0 && {deletedHiddenStatements})
    })
  }
}

const duplicateNodeOffset = (graph, selectedNodes, actionMemos) => {
  const box = calculateBoundingBox(selectedNodes, graph, 1)
  const offset = new Vector(box.right - box.left, box.bottom - box.top)
  if (actionMemos.lastDuplicateAction) {
    const action = actionMemos.lastDuplicateAction
    const newNodeId = Object.keys(action.nodeIdMap)[0]
    if (newNodeId) {
      const oldNodeId = action.nodeIdMap[newNodeId].oldNodeId
      const oldNode = graph.nodes.find(n => idsMatch(n.id, oldNodeId))
      const newNode = graph.nodes.find(n => idsMatch(n.id, newNodeId))
      if (oldNode && newNode) {
        const translation = newNode.position.vectorFrom(oldNode.position)
        if (translation.dx > offset.dx || translation.dy > offset.dy) {
          return translation
        }
      }
    }
  }
  return offset
}

const inverseNodeMap = (actionMemos) => {
  if (actionMemos.lastDuplicateAction) {
    const action = actionMemos.lastDuplicateAction
    const map = {}
    for (const [newNodeId, nodeSpec] of Object.entries(action.nodeIdMap)) {
      map[nodeSpec.oldNodeId] = newNodeId
    }
    return map
  }
  return {}
}

export const duplicateSelection = () => {
  return function (dispatch, getState) {
    const state = getState()
    const selection = state.selection
    const graph = getPresentGraph(state)
    const actionMemos = state.actionMemos

    const nodesToDuplicate = selectedNodes(graph, selection)
    const nodeIdMap = {}
    const oldNodeToNewNodeMap = {}
    const relationshipsToBeDuplicated = {}

    if (nodesToDuplicate.length > 0) {
      // The offset is worked out from the nodes as they are drawn
      const styledGraph = withClassStyles(graph)
      const offset = duplicateNodeOffset(styledGraph, selectedNodes(styledGraph, selection), actionMemos)

      let newNodeId = nextAvailableId(graph.nodes)
      nodesToDuplicate.forEach((oldNode) => {
        nodeIdMap[newNodeId] = {
          oldNodeId: oldNode.id,
          position: oldNode.position.translate(offset)
        }
        oldNodeToNewNodeMap[oldNode.id] = newNodeId
        newNodeId = nextId(newNodeId)
      })

      graph.relationships.forEach(relationship => {
        if (nodeSelected(selection, relationship.fromId) || nodeSelected(selection, relationship.toId)) {
          relationshipsToBeDuplicated[relationship.id] = true
        }
      })
    }

    selectedRelationshipIds(selection).forEach((relationshipId) => {
      relationshipsToBeDuplicated[relationshipId] = true
    })

    const previousNodeMap = inverseNodeMap(actionMemos)

    const shownRelationships = getShownGraph(state).relationships
    const relationshipIdMap = {}
    let newRelationshipId = nextAvailableId(graph.relationships)
    Object.keys(relationshipsToBeDuplicated).forEach((relationshipId) => {
      const oldRelationship = graph.relationships.find(r => idsMatch(relationshipId, r.id))
      const {fromId, toId} = oldRelationship
      const isType = typeKey(graph, fromId, toId) !== null
      // A copied type stays with the same class, and a type is never doubled
      if (isType && !oldNodeToNewNodeMap[fromId] && !oldNodeToNewNodeMap[toId]) return
      const newEnd = nodeId => oldNodeToNewNodeMap[nodeId] || (!isType && previousNodeMap[nodeId]) || nodeId
      relationshipIdMap[newRelationshipId] = {
        oldRelationshipId: relationshipId,
        relationshipType: oldRelationship.type,
        fromId: newEnd(fromId),
        toId: newEnd(toId),
        ...(!shownRelationships.includes(oldRelationship) && {hidden: true})
      }
      newRelationshipId = nextId(newRelationshipId)
    })

    if (isRdf(graph) && Object.keys(nodeIdMap).length === 0 && Object.keys(relationshipIdMap).length === 0) return

    dispatch(duplicateNodesAndRelationships(nodeIdMap, relationshipIdMap))
  }
}

export const reverseRelationships = selection => ({
  category: 'GRAPH',
  type: 'REVERSE_RELATIONSHIPS',
  selection
})

export const inlineRelationships = selection => {
  return function (dispatch, getState) {
    const state = getState()
    const graph = getPresentGraph(state)
    const relationshipSpecs = selectedRelationships(graph, selection).map(relationship => {
      const targetNode = graph.nodes.find(node => node.id === relationship.toId)
      return {
        addPropertiesNodeId: relationship.fromId,
        labels: targetNode.labels,
        properties: targetNode.properties,
        removeNodeId: relationship.toId
      }
    })
    dispatch({
      category: 'GRAPH',
      type: 'INLINE_RELATIONSHIPS',
      relationshipSpecs
    })
  }
}

export const importNodesAndRelationships = (importedGraph) => {
  return function (dispatch, getState) {
    const state = getState()
    const openGraph = getPresentGraph(state)
    const graph = isRdf(openGraph) ? withoutUntouched(openGraph) : openGraph
    const replacesNode = graph !== openGraph
    const boundingBox = (!replacesNode && getVisualGraph(state).boundingBox()) || new BoundingBox(0,0,0,0)
    const vector = new Vector(
      boundingBox.right + graph.style.radius * 1.5,
      boundingBox.top + graph.style.radius
    )

    const newNodes = []
    const newRelationships = []
    const nodeIdMap = {}

    let newNodeId = nextAvailableId(graph.nodes)
    importedGraph.nodes.forEach(oldNode => {
      nodeIdMap[oldNode.id] = newNodeId
      const newNode = {
        ...oldNode,
        id: newNodeId
      }
      newNodes.push(translate(newNode, vector))
      newNodeId = nextId(newNodeId)
    })

    let newRelationshipId = nextAvailableId(graph.relationships)
    importedGraph.relationships.forEach(oldRelationship => {
      const newRelationship = {
        ...oldRelationship,
        id: newRelationshipId,
        fromId: nodeIdMap[oldRelationship.fromId],
        toId: nodeIdMap[oldRelationship.toId]
      }
      newRelationships.push(newRelationship)
      newRelationshipId = nextId(newRelationshipId)
    })

    dispatch({
      category: 'GRAPH',
      type: 'IMPORT_NODES_AND_RELATIONSHIPS',
      nodes: newNodes,
      relationships: newRelationships,
      ...(replacesNode && {replacedNodeId: openGraph.nodes[0].id}),
      rdf: importedGraph.rdf && withImportedContent(
        graph,
        {nodes: newNodes, relationships: newRelationships, rdf: importedGraph.importedRdf},
        importedGraph.rdf,
        new Map(importedGraph.nodes.map(({id}) => [id, nodeIdMap[id]]))
      )
    })
  }
}

export const convertCaptionsToLabels = () => {
  return function (dispatch, getState) {
    const state = getState()
    const selection = state.selection
    const graph = getPresentGraph(state)
    const nodesToConvert = selectedNodes(graph, selection)
    const nodeLabels = Object.fromEntries(nodesToConvert.map(node => {
      return [node.id, node.caption]
    }))
    dispatch(addLabels(nodeLabels))
    dispatch(setNodeCaption(selection, ''))
  }
}

export const convertCaptionsToPropertyValues = () => {
  return function (dispatch, getState) {
    const state = getState()
    const selection = state.selection
    const graph = getPresentGraph(state)
    const nodesToConvert = selectedNodes(graph, selection)
    const nodePropertyValues = Object.fromEntries(nodesToConvert.map(node => {
      return [node.id, node.caption]
    }))
    dispatch(setPropertyValues('', nodePropertyValues))
    dispatch(setNodeCaption(selection, ''))
  }
}