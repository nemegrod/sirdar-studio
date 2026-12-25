import {createSelector} from "reselect";
import memoize from "memoizee";
import VisualNode from "../graphics/VisualNode";
import ResolvedRelationship from "../graphics/ResolvedRelationship";
import VisualGraph from "../graphics/VisualGraph";
import TransformationHandles from "../graphics/TransformationHandles";
import {PinMarkers} from "../graphics/PinMarkers";
import {bundle} from "../model/graph/relationshipBundling";
import {RoutedRelationshipBundle} from "../graphics/RoutedRelationshipBundle";
import CanvasAdaptor from "../graphics/utils/CanvasAdaptor";
import {nodeEditing, nodeSelected, relationshipSelected, selectedNodeIds} from "../model/selection";
import {computeRelationshipAttachments} from "../graphics/relationshipAttachment";
import {BackgroundImage} from "../graphics/BackgroundImage";
import {moveTo} from "../model/Node";
import {isRdf} from "../model/rdf/notation";
import {showLayers} from "../model/rdf/layers";
import {withClassStyles} from "../model/rdf/classStyle";
import {withCanvasTexts} from "../model/rdf/nodeNames";

const getSelection = (state) => state.selection
const getMouse = (state) => state.mouse
const getViewTransformation = (state) => state.viewTransformation
const getCachedImages = (state) => state.cachedImages
const isViewModeActive = (state) => !!state.viewMode?.active

export const getPresentGraph = state => state.graph.present || state.graph

export const getShownGraph = createSelector(
  [getPresentGraph, state => state.rdfLayers?.shown],
  (graph, shown) => shown && isRdf(graph) ? showLayers(graph, shown) : graph
)

// The shown graph in which individuals have the style of their class, and the nodes of an RDF
// diagram the text that is drawn. The class counts also while its layer is hidden.
export const getStyledGraph = createSelector(
  [getPresentGraph, getShownGraph, state => state.rdfLayers?.shown],
  (graph, shownGraph, shown) => {
    const styledGraph = withClassStyles(graph)
    const drawnGraph = styledGraph === graph
      ? shownGraph
      : shown ? showLayers(styledGraph, shown) : styledGraph
    return isRdf(graph) ? withCanvasTexts(drawnGraph) : drawnGraph
  }
)

export const getGraph = createSelector(
  [getStyledGraph, state => state.viewMode?.active ? state.viewMode.positions : null],
  (graph, positions) => positions ? {
    ...graph,
    nodes: graph.nodes.map(node => positions[node.id] ? moveTo(node, positions[node.id]) : node)
  } : graph
)

export const measureTextContext = (() => {
  const canvas = window.document.createElement('canvas')
  return new CanvasAdaptor(canvas.getContext('2d'))
})()

export const getVisualNode = (() => {
  const factory = (node, graph, selection, cachedImages) => {
    return new VisualNode(
      node,
      graph,
      nodeSelected(selection, node.id),
      nodeEditing(selection, node.id),
      measureTextContext,
      cachedImages
    )
  }
  return memoize(factory, { max: 10000 })
})()

export const getVisualGraph = createSelector(
  [getGraph, getStyledGraph, getSelection, getCachedImages],
  (graph, styledGraph, selection, cachedImages) => {
    // With temporary positions, the nodes at their drawn positions are moved instead of built anew
    const visualNodes = graph.nodes.reduce((nodeMap, node, i) => {
      const visualNode = getVisualNode(styledGraph.nodes[i], styledGraph, selection, cachedImages)
      nodeMap[node.id] = graph === styledGraph ? visualNode : visualNode.movedTo(node, graph)
      return nodeMap
    }, {})

    const relationshipAttachments = computeRelationshipAttachments(graph, visualNodes)

    const resolvedRelationships = graph.relationships.map(relationship =>
      new ResolvedRelationship(
        relationship,
        visualNodes[relationship.fromId],
        visualNodes[relationship.toId],
        relationshipAttachments.start[relationship.id],
        relationshipAttachments.end[relationship.id],
        relationshipSelected(selection, relationship.id),
        graph)
    )
    const relationshipBundles = bundle(resolvedRelationships).map(bundle => {
      return new RoutedRelationshipBundle(bundle, graph, selection, measureTextContext, cachedImages);
    })

    return new VisualGraph(graph, visualNodes, relationshipBundles, measureTextContext)
  }
)

export const getBackgroundImage = createSelector(
  [getGraph, getCachedImages],
  (graph, cachedImages) => {
    return new BackgroundImage(graph.style, cachedImages)
  }
)

export const getTransformationHandles = createSelector(
  [getVisualGraph, getSelection, getMouse, getViewTransformation, isViewModeActive],
  (visualGraph, selection, mouse, viewTransformation, viewModeActive) => {
    const transformable = viewModeActive ? {entities: []} : selection
    return new TransformationHandles(visualGraph, transformable, mouse, viewTransformation)
  }
)

export const getPinMarkers = createSelector(
  [getVisualGraph, state => state.viewMode?.pins, getViewTransformation, isViewModeActive],
  (visualGraph, pins, viewTransformation, viewModeActive) =>
    viewModeActive ? new PinMarkers(visualGraph, pins, viewTransformation) : null
)

export const getPositionsOfSelectedNodes = createSelector(
  [getVisualGraph, getSelection],
  (visualGraph, selection) => {
    const nodePositions = []
    selectedNodeIds(selection).forEach((nodeId) => {
      const visualNode = visualGraph.nodes[nodeId]
      nodePositions.push({
        nodeId: visualNode.id,
        position: visualNode.position,
        radius: visualNode.radius
      })
    })
    return nodePositions
  }
)