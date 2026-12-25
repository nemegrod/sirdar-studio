import {getPinMarkers, getPositionsOfSelectedNodes, getPresentGraph, getTransformationHandles, getVisualGraph} from "../selectors/"
import {activateEditingOf, clearSelection, toggleSelection} from "./selection"
import {connectNodes, createNodesAndRelationships, moveNodesEndDrag, tryMoveHandle, tryMoveNode} from "./graph"
import {adjustViewport} from "./viewTransformation"
import {takeOverViewport} from "./zoom"
import {hoverPin, unpinNode, viewNodeDragged} from "./viewMode"
import {toggleInspector} from "./applicationLayout"
import {activateRing, deactivateRing, tryDragRing} from "./dragToCreate"
import {selectItemsInMarquee, setMarquee} from "./selectionMarquee"

const toGraphPosition = (state, canvasPosition) => state.viewTransformation.inverse(canvasPosition)

export const wheel = (vector) => {
  return function (dispatch, getState) {
    const state = getState()
    if (!getVisualGraph(state).boundingBox()) return

    const { scale, offset } = state.viewTransformation
    const newOffset = offset.plus(vector.scale(scale).invert())
    dispatch(takeOverViewport())
    dispatch(adjustViewport(scale, newOffset.dx, newOffset.dy))
  }
}

export const doubleClick = (canvasPosition) => {
  return function (dispatch, getState) {
    const state = getState()
    if (state.viewMode.active) return

    const visualGraph = getVisualGraph(state)
    const graphPosition = toGraphPosition(state, canvasPosition)
    const item = visualGraph.entityAtPoint(graphPosition)
    if (item) {
      dispatch(activateEditingOf(item))
    }
  }
}

export const mouseDown = (canvasPosition, multiSelectModifierKey) => {
  return function (dispatch, getState) {
    const state = getState();
    if (state.viewMode.active) {
      dispatch(mouseDownInViewMode(canvasPosition, multiSelectModifierKey))
      return
    }

    const visualGraph = getVisualGraph(state)
    const transformationHandles = getTransformationHandles(state)
    const graphPosition = toGraphPosition(state, canvasPosition)

    const handle = transformationHandles.handleAtPoint(canvasPosition)
    if (handle) {
      dispatch(mouseDownOnHandle(handle.corner, canvasPosition, getPositionsOfSelectedNodes(state)))
    } else {
      const item = visualGraph.entityAtPoint(graphPosition)
      if (item) {
        switch (item.entityType) {
          case 'node':
            dispatch(toggleSelection([item], multiSelectModifierKey ? 'xor' : 'at-least'))
            dispatch(mouseDownOnNode(item, canvasPosition, graphPosition))
            break

          case 'relationship':
            dispatch(toggleSelection([item], multiSelectModifierKey ? 'xor' : 'at-least'))
            break

          case 'nodeRing':
            dispatch(mouseDownOnNodeRing(item, canvasPosition))
            break
        }
      } else {
        if (!multiSelectModifierKey) {
          dispatch(clearSelection())
        }
        dispatch(mouseDownOnCanvas(canvasPosition, graphPosition))
      }
    }
  }
}

const mouseDownInViewMode = (canvasPosition, multiSelectModifierKey) => {
  return function (dispatch, getState) {
    const state = getState()
    const pinnedNodeId = getPinMarkers(state).nodeAtPoint(canvasPosition)
    if (pinnedNodeId !== null) {
      dispatch(mouseDownOnPin(pinnedNodeId, canvasPosition))
      return
    }

    const graphPosition = toGraphPosition(state, canvasPosition)
    const item = getVisualGraph(state).entityAtPoint(graphPosition)
    if (item && item.entityType !== 'nodeRing') {
      dispatch(toggleSelection([item], multiSelectModifierKey ? 'xor' : 'at-least'))
      if (item.entityType === 'node') {
        dispatch(mouseDownOnNode(item, canvasPosition, graphPosition, multiSelectModifierKey))
      } else if (!multiSelectModifierKey) {
        dispatch(openInspector())
      }
    } else {
      if (!multiSelectModifierKey) {
        dispatch(clearSelection())
      }
      dispatch(mouseDownOnCanvas(canvasPosition, graphPosition))
    }
  }
}

const openInspector = () => {
  return function (dispatch, getState) {
    if (!getState().applicationLayout.inspectorVisible) {
      dispatch(toggleInspector())
    }
  }
}

const mouseDownOnPin = (nodeId, canvasPosition) => ({
  type: 'MOUSE_DOWN_ON_PIN',
  nodeId,
  position: canvasPosition
})

const mouseDownOnHandle = (corner, canvasPosition, nodePositions) => ({
  type: 'MOUSE_DOWN_ON_HANDLE',
  corner,
  canvasPosition,
  nodePositions
})

export const lockHandleDragType = (dragType) => ({
  type: 'LOCK_HANDLE_DRAG_MODE',
  dragType
})

const mouseDownOnNode = (node, canvasPosition, graphPosition, multiSelect) => ({
  type: 'MOUSE_DOWN_ON_NODE',
  node,
  position: canvasPosition,
  graphPosition,
  multiSelect
})

const mouseDownOnNodeRing = (node, canvasPosition) => ({
  type: 'MOUSE_DOWN_ON_NODE_RING',
  node,
  position: canvasPosition
})

const mouseDownOnCanvas = (canvasPosition, graphPosition) => ({
  type: 'MOUSE_DOWN_ON_CANVAS',
  canvasPosition,
  graphPosition
})

const furtherThanDragThreshold = (previousPosition, newPosition) => {
  const movementDelta = newPosition.vectorFrom(previousPosition)
  return movementDelta.distance() >= 3
}

export const mouseMove = (canvasPosition) => {
  return function (dispatch, getState) {
    const state = getState();
    const visualGraph = getVisualGraph(state)
    const graphPosition = toGraphPosition(state, canvasPosition)
    const dragging = state.gestures.dragToCreate
    const mouse = state.mouse
    const previousPosition = mouse.mousePosition

    if (state.viewMode.active && ['NONE', 'NODE', 'PIN'].includes(mouse.dragType)) {
      dispatch(mouseMoveInViewMode(canvasPosition))
      return
    }

    switch (mouse.dragType) {
      case 'NONE':
        const item = visualGraph.entityAtPoint(graphPosition)
        if (item && item.entityType === 'nodeRing') {
          if (dragging.sourceNodeId === null || (dragging.sourceNodeId && item.id !== dragging.sourceNodeId)) {
            dispatch(activateRing(item.id, item.type))
          }
        } else {
          if (dragging.sourceNodeId !== null) {
            dispatch(deactivateRing())
          }
        }
        break

      case 'HANDLE':
      case 'HANDLE_ROTATE':
      case 'HANDLE_SCALE':
        if (mouse.dragged || furtherThanDragThreshold(previousPosition, canvasPosition)) {
          dispatch(tryMoveHandle({
            dragType: mouse.dragType,
            corner: mouse.corner,
            initialNodePositions: mouse.initialNodePositions,
            initialMousePosition: mouse.initialMousePosition,
            newMousePosition: canvasPosition
          }))
        }
        break

      case 'NODE':
        if (mouse.dragged || furtherThanDragThreshold(previousPosition, canvasPosition)) {
          dispatch(tryMoveNode({
            nodeId: mouse.node.id,
            oldMousePosition: previousPosition,
            newMousePosition: canvasPosition
          }))
        }
        break

      case 'NODE_RING':
        dispatch(tryDragRing(mouse.node.id, graphPosition))
        break

      case 'CANVAS':
      case 'MARQUEE':
        dispatch(setMarquee(mouse.mouseDownPosition, graphPosition))
        break
    }
  }
}

const mouseMoveInViewMode = (canvasPosition) => {
  return function (dispatch, getState) {
    const state = getState()
    const mouse = state.mouse

    if (mouse.dragType === 'NONE') {
      const nodeId = getPinMarkers(state).nodeAtPoint(canvasPosition)
      if (nodeId !== state.viewMode.hoveredPin) {
        dispatch(hoverPin(nodeId))
      }
    } else if (mouse.dragged || furtherThanDragThreshold(mouse.mousePosition, canvasPosition)) {
      if (mouse.dragType === 'PIN') {
        // A press on a marker that moves does nothing, so the gesture ends here
        dispatch(endDrag())
      } else {
        const position = toGraphPosition(state, canvasPosition).translate(mouse.mouseToNodeVector)
        dispatch(viewNodeDragged(mouse.node.id, position, canvasPosition))
      }
    }
  }
}

const mouseUpInViewMode = () => {
  return function (dispatch, getState) {
    const mouse = getState().mouse
    if (mouse.dragType === 'PIN') {
      dispatch(unpinNode(mouse.nodeId))
    } else if (mouse.dragType === 'NODE' && !mouse.dragged && !mouse.multiSelect) {
      dispatch(openInspector())
    }
  }
}

export const mouseUp = () => {
  return function (dispatch, getState) {
    const state = getState();
    const mouse = state.mouse
    const graph = getPresentGraph(state)

    if (state.viewMode.active && mouse.dragType !== 'MARQUEE') {
      dispatch(mouseUpInViewMode())
      dispatch(endDrag())
      return
    }

    switch (mouse.dragType) {
      case 'MARQUEE':
        dispatch(selectItemsInMarquee())
        break
      case 'HANDLE':
        dispatch(moveNodesEndDrag(getPositionsOfSelectedNodes(state)))
        break
      case 'NODE':
        dispatch(moveNodesEndDrag(getPositionsOfSelectedNodes(state)))
        break
      case 'NODE_RING':
        const dragToCreate = state.gestures.dragToCreate;

        if (dragToCreate.sourceNodeId) {
          if (dragToCreate.targetNodeIds.length > 0) {
            dispatch(connectNodes(
              [dragToCreate.sourceNodeId, ...dragToCreate.secondarySourceNodeIds],
              dragToCreate.targetNodeIds
            ))
          } else if (dragToCreate.newNodePosition) {
            const sourceNodePosition = graph.nodes.find(node => node.id === dragToCreate.sourceNodeId).position
            const targetNodeDisplacement = dragToCreate.newNodePosition.vectorFrom(sourceNodePosition)
            dispatch(createNodesAndRelationships(
              [dragToCreate.sourceNodeId, ...dragToCreate.secondarySourceNodeIds],
              targetNodeDisplacement
            ))
          }
        }
        break
    }

    dispatch(endDrag())
  }
}

export const endDrag = () => {
  return {
    type: 'END_DRAG'
  }
}


