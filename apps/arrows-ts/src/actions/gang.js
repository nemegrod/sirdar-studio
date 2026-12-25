import { getCommonCaption } from "../model/gang"
import { nextAvailableId } from "../model/Id"
import { moveNodes } from "./graph"
import { clearSelection } from "./selection";
import { getPresentGraph } from "../selectors";
import {nodeSelected} from "../model/selection";
import {Guides} from "../model/guides/guides";

export const createClusterGang = (nodePositions, initialPositions) => (dispatch, getState) => {
  const state = getState()
  const graph = getPresentGraph(state)
  const combinedNodeIds = nodePositions.map(nodePos => nodePos.nodeId)
  const combinedNodes = graph.nodes.filter(node => combinedNodeIds.includes(node.id))

  const commonCaption = getCommonCaption(combinedNodes)

  let { commonProps, caption } = commonCaption
  const commonKeys = Object.keys(commonProps)
  if (commonKeys.length > 0) {
    caption = commonProps[commonKeys[0]]
  }

  const superNodeId = nextAvailableId(state.gangs || [], 'c')
  dispatch(clearSelection())
  
  dispatch(createCluster(superNodeId, caption, nodePositions[0].position, 'cluster', initialPositions))
  dispatch(moveNodes(null, null, initialPositions, new Guides(), true))
}

export const createCluster = (nodeId, caption, position, nodeType, initialPositions, initialClusterPosition = position) => ({
  type: 'CREATE_CLUSTER',
  category: 'GRAPH',
  nodeId,
  caption,
  position,
  nodeType,
  properties: {},
  members: initialPositions,
  style: {
    'radius': 50,
    'node-color': '#FFF',
    'border-width': '2',
    'caption-color': '#000'
  },
  initialPosition: initialClusterPosition
})

export const removeClusterGang = nodeId => (dispatch, getState) => {
  const { gangs, selection } = getState()
  const cluster = gangs.find(gang => gang.id === nodeId)

  if (!cluster.position.isEqual(cluster.initialPosition)) {
    const newMemberPositions = cluster.members.map(nodePos => ({
      nodeId: nodePos.nodeId,
      position: nodePos.position.translate(cluster.position.vectorFrom(cluster.initialPosition))
    }))

    dispatch(moveNodes(null, null, newMemberPositions, new Guides(), true))
  }

  if (nodeSelected(selection, nodeId)) {
    dispatch(clearSelection())
  }

  dispatch(removeCluster(nodeId))
}

export const removeCluster = nodeId => ({
  type: 'REMOVE_CLUSTER',
  category: 'GRAPH',
  nodeId
})
