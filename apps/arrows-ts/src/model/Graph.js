import {completeWithDefaults} from "./styling";
import {otherNodeId} from "./Relationship";
import {nextAvailableId} from "./Id";
import {Point} from "./Point";
import {LPG, RDF} from "./rdf/notation";
import {ASSETS} from "./rdf/layers";

export const defaultBaseIri = 'http://example.org/'

export const emptyGraph = (notation = LPG) => {
  if (notation === RDF) {
    return {
      notation: RDF,
      rdf: {
        baseIri: defaultBaseIri,
        prefixes: [],
        objectProperties: [],
        followsClassStyle: true,
        nodeLabels: true
      },
      nodes: [],
      relationships: [],
      style: completeWithDefaults({})
    }
  }

  return {
    nodes: [{
      id: nextAvailableId([]),
      position: new Point(0, 0),
      caption: '',
      style: {},
      labels: [],
      properties: {}
    }],
    relationships: [],
    style: completeWithDefaults({})
  }
}

export const firstNodeId = nextAvailableId([])

// What a new diagram starts with: one blank node, which in RDF is an individual (FR-037)
export const newGraph = (notation) => {
  const graph = emptyGraph(notation)
  if (notation !== RDF) return graph

  return {
    ...graph,
    nodes: [{
      id: firstNodeId,
      position: new Point(0, 0),
      caption: '',
      style: {},
      labels: [],
      properties: {},
      layer: ASSETS
    }]
  }
}

export const getNodeIdMap = graph => graph.nodes.reduce((nodeIdMap, node) => {
  nodeIdMap[node.id] = node
  return nodeIdMap
}, {})

const addUsedCodePoints = (set, string) => {
  for (const char of string) {
    set.add(char.codePointAt(0))
  }
}

export const usedCodePoints = (graph) => {
  const codePoints = new Set()
  graph.nodes.forEach(node => {
    addUsedCodePoints(codePoints, node.caption)
    for (const [key, value] of Object.entries(node.properties)) {
      addUsedCodePoints(codePoints, key)
      addUsedCodePoints(codePoints, value)
    }
  })
  graph.relationships.forEach(relationship => {
    addUsedCodePoints(codePoints, relationship.type)
    for (const [key, value] of Object.entries(relationship.properties)) {
      addUsedCodePoints(codePoints, key)
      addUsedCodePoints(codePoints, value)
    }
  })
  return codePoints
}

export const neighbourPositions = (node, graph) => {
  return graph.relationships
    .filter(relationship => node.id === relationship.fromId || node.id === relationship.toId)
    .filter(relationship => relationship.fromId !== relationship.toId )
    .map(relationship => {
      const otherId = otherNodeId(relationship, node.id);
      const otherNode = graph.nodes.find(otherNode => otherNode.id === otherId)
      return otherNode.position
    })
}

export const graphsDifferInMoreThanPositions = (graph1, graph2) => {
  return nodesDifferInMoreThanPositions(graph1.nodes, graph2.nodes) ||
    graph1.relationships !== graph2.relationships ||
    graph1.style !== graph2.style
}

const nodesDifferInMoreThanPositions = (nodes1, nodes2) => {
  if (nodes1.length !== nodes2.length) return true
  return nodes1.some((node1, i) => {
    const node2 = nodes2[i]
    return (
      node1.id !== node2.id ||
      node1.caption !== node2.caption ||
      node1.iri !== node2.iri ||
      node1.language !== node2.language ||
      node1.nameOnly !== node2.nameOnly ||
      node1.style !== node2.style ||
      node1.labels !== node2.labels ||
      node1.properties !== node2.properties
    )
  })
}