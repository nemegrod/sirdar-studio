import {newGraph} from "../model/Graph";
import {addLabel, renameLabel, removeLabel, moveTo, setCaption} from "../model/Node";
import { reverse, setType, unfollowedOf } from "../model/Relationship";
import { removeProperty, renameProperty, setArrowsProperty, setProperty, removeArrowsProperty } from "../model/properties";
import { idsMatch } from "../model/Id";
import { nodeStyleAttributes, relationshipStyleAttributes } from "../model/styling";
import undoable, { groupByActionTypes } from 'redux-undo';
import {nodeSelected, relationshipSelected} from "../model/selection";
import {isRdf, RDF} from "../model/rdf/notation";
import {ONTOLOGY, withValidTypeArrows} from "../model/rdf/layers";
import {nameToIri} from "../model/rdf/names";
import {nameFields, withIri, withLanguage, withoutFirstLabel, withText} from "../model/rdf/nodeNames";
import {mergeProperties, renameWithoutLoss } from "../model/rdf/nodeProperties";
import {followKey} from "../model/rdf/classStyle";
import {withoutDeleted} from "../model/rdf/domainRange";
import {deleteHiddenWith, hiddenAbout, mapNodeIds, withContent} from "../model/rdf/hidden";
import {withClassTables} from "../model/rdf/classTable";

const layerOfNewNode = (graph, layer) => isRdf(graph) ? {layer: layer || ONTOLOGY} : {}

const withRdf = (graph, changes) => ({...graph, rdf: {...graph.rdf, ...changes}})

const hasSettings = settings => Object.values(settings).some(value => !!value)

const settingKeys = ['functional', 'transitive', 'symmetric', 'subPropertyOf', 'inverseOf']

const sameSettings = (settings, others) => settingKeys.every(key => (settings[key] || '') === (others[key] || ''))

const changeGraph = (state, action) => {
  switch (action.type) {
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
      return newGraph(action.notation)

    case 'CREATE_NODE': {
      const newNodes = state.nodes.slice();
      newNodes.push({
        id: action.newNodeId,
        position: action.newNodePosition,
        caption: action.caption,
        style: action.style,
        labels: [],
        properties: {},
        ...layerOfNewNode(state, action.layer)
      })
      return {...state, nodes: newNodes}
    }

    case 'CREATE_NODES_AND_RELATIONSHIPS': {
      const newNodes = [...state.nodes, ...action.targetNodeIds.map((targetNodeId, i) => {
        return {
          id: targetNodeId,
          position: action.targetNodePositions[i],
          caption: action.caption,
          style: action.style,
          labels: [],
          properties: {},
          ...layerOfNewNode(state, action.layer)
        }
      })]
      const newRelationships = [...state.relationships, ...action.newRelationshipIds.map((newRelationshipId, i) => {
        return {
          id: newRelationshipId,
          type: '',
          style: {},
          properties: {},
          fromId: action.sourceNodeIds[i],
          toId: action.targetNodeIds[i]
        }
      })]

      return {...state, nodes: newNodes, relationships: newRelationships}
    }

    case 'CONNECT_NODES':
    case 'ADD_TYPES': {
      const newRelationships = [...state.relationships, ...action.newRelationshipIds.map((newRelationshipId, i) => {
        return {
          id: newRelationshipId,
          type: action.relationshipType || '',
          style: {},
          properties: {},
          fromId: action.sourceNodeIds[i],
          toId: action.targetNodeIds[i]
        }
      })]
      return {...state, relationships: newRelationships}
    }

    case 'SET_NODE_CAPTION': {
      const setLabel = node => {
        const labelled = withText(node, action.caption, state.rdf)
        return action.language === undefined ? labelled : withLanguage(labelled, action.language)
      }
      const setText = isRdf(state) ? setLabel : node => setCaption(node, action.caption)
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? setText(node) : node)
      }
    }

    case 'REMOVE_FIRST_LABEL':
      return {
        ...state,
        nodes: state.nodes.map(node => node.id === action.nodeId ? withoutFirstLabel(node, state.rdf) : node)
      }

    case 'SET_NODE_IRI':
      return {
        ...state,
        nodes: state.nodes.map(node => node.id === action.nodeId ? withIri(node, action.iri, state.rdf) : node)
      }

    case 'SET_LABEL_LANGUAGE':
      return {
        ...state,
        nodes: state.nodes.map(node => node.id === action.nodeId ? withLanguage(node, action.language) : node)
      }

    case 'ADD_LABEL': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? addLabel(node, action.label) : node)
      }
    }

    case 'ADD_LABELS': {
      return {
        ...state,
        nodes: state.nodes.map((node) => action.nodeLabels.hasOwnProperty(node.id) ? addLabel(node, action.nodeLabels[node.id]) : node)
      }
    }

    case 'RENAME_LABEL': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? renameLabel(node, action.oldLabel, action.newLabel) : node)
      }
    }

    case 'REMOVE_LABEL': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? removeLabel(node, action.label) : node)
      }
    }

    case 'MERGE_NODES': {
      const nodeIdMap = new Map()
      for (const spec of action.mergeSpecs) {
        for (const purgedNodeId of spec.purgedNodeIds) {
          nodeIdMap.set(purgedNodeId, spec.survivingNodeId)
        }
      }
      const translateNodeId = (nodeId) => nodeIdMap.has(nodeId) ? nodeIdMap.get(nodeId) : nodeId
      return {
        ...state,
        nodes: state.nodes
          .filter(node => {
            return !action.mergeSpecs.some(spec => spec.purgedNodeIds.includes(node.id))
          })
          .map(node => {
            const spec = action.mergeSpecs.find(spec => spec.survivingNodeId === node.id)
            if (spec) {
              let mergedProperties = node.properties
              for (const purgedNodeId of spec.purgedNodeIds) {
                const purgedNode = state.nodes.find(node => node.id === purgedNodeId)
                mergedProperties = isRdf(state)
                  ? mergeProperties(mergedProperties, purgedNode.properties, state.rdf)
                  : {...mergedProperties, ...purgedNode.properties}
              }
              return {
                ...node,
                properties: mergedProperties,
                position: spec.position
              }
            } else {
              return node
            }
          }),
        relationships: state.relationships
          .map(relationship => {
            return {
              ...relationship,
              fromId: translateNodeId(relationship.fromId),
              toId: translateNodeId(relationship.toId),
            }
          }),
        ...(isRdf(state) && {rdf: mapNodeIds(state.rdf, nodeIdMap)})
      }
    }

    case 'RENAME_PROPERTY': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? (isRdf(state) ? renameWithoutLoss : renameProperty)(node, action.oldPropertyKey, action.newPropertyKey) : node),
        // RDF arrows have no properties
        relationships: isRdf(state) ? state.relationships : state.relationships.map((relationship) => relationshipSelected(action.selection, relationship.id) ? renameProperty(relationship, action.oldPropertyKey, action.newPropertyKey) : relationship)
      }
    }

    case 'SET_PROPERTY': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? setProperty(node, action.key, action.value) : node),
        // RDF arrows have no properties
        relationships: isRdf(state) ? state.relationships : state.relationships.map((relationship) => relationshipSelected(action.selection, relationship.id) ? setProperty(relationship, action.key, action.value) : relationship)
      }
    }

    case 'SET_PROPERTY_VALUES': {
      return {
        ...state,
        nodes: state.nodes.map((node) => action.nodePropertyValues.hasOwnProperty(node.id) ? setProperty(node, action.key, action.nodePropertyValues[node.id]) : node)
      }
    }

    case 'SET_ARROWS_PROPERTY': {
      const newState = {
        ...state,
        nodes: state.nodes.map((node) =>
          nodeStyleAttributes.includes(action.key) && nodeSelected(action.selection, node.id)
            ? setArrowsProperty(node, action.key, action.value)
            : node),
        relationships: state.relationships.map((relationship) =>
          relationshipStyleAttributes.includes(action.key) && relationshipSelected(action.selection, relationship.id)
            ? setArrowsProperty(relationship, action.key, action.value)
            : relationship)
      }
      if (!isRdf(state)) return newState

      // The individuals of a class follow a setting from the time it is changed there
      const classIds = state.nodes
        .filter(node => node.layer === ONTOLOGY && nodeSelected(action.selection, node.id))
        .map(node => node.id)
      return followKey(newState, classIds, action.key)
    }

    case 'REMOVE_PROPERTY': {
      return {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? removeProperty(node, action.key) : node),
        // RDF arrows have no properties
        relationships: isRdf(state) ? state.relationships : state.relationships.map((relationship) => relationshipSelected(action.selection, relationship.id) ? removeProperty(relationship, action.key) : relationship)
      }
    }

    case 'REMOVE_ARROWS_PROPERTY': {
      const newState = {
        ...state,
        nodes: state.nodes.map((node) => nodeSelected(action.selection, node.id) ? removeArrowsProperty(node, action.key) : node),
        relationships: state.relationships.map((relationship) => relationshipSelected(action.selection, relationship.id) ? removeArrowsProperty(relationship, action.key) : relationship)
      }
      if (!isRdf(state)) return newState

      // An individual without its own setting follows its class
      const changedIds = state.nodes
        .filter(node => nodeSelected(action.selection, node.id) && node.style.hasOwnProperty(action.key))
        .map(node => node.id)
      return followKey(newState, changedIds, action.key)
    }

    case 'SET_GRAPH_STYLE': {
      const graphStyle = { ...state.style }
      graphStyle[action.key] = action.value
      return {
        ...state,
        style: graphStyle
      }
    }

    case 'SET_GRAPH_STYLES': {
      const graphStyle = { ...state.style }
      for (const [key, value] of Object.entries(action.style)) {
        graphStyle[key] = value
      }
      return {
        ...state,
        style: graphStyle,
        ...(isRdf(state) && {rdf: withClassTables(state.rdf, action.classTables)})
      }
    }

    case 'MOVE_NODES':
    case 'MOVE_NODES_END_DRAG':
    case 'KEEP_LAYOUT':
      const nodeIdToNode = {}
      let clean = true
      state.nodes.forEach((node) => {
        nodeIdToNode[node.id] = node
      })
      action.nodePositions.forEach((nodePosition) => {
        if(nodeIdToNode[nodePosition.nodeId]) {
          const oldNode = nodeIdToNode[nodePosition.nodeId]
          clean &= oldNode.position.isEqual(nodePosition.position)
          nodeIdToNode[nodePosition.nodeId] = moveTo(oldNode, nodePosition.position)
        }
      })

      if (clean) return state

      return {
        ...state,
        nodes: Object.values(nodeIdToNode)
      }

    case 'SET_RELATIONSHIP_TYPE' :
      return {
        ...state,
        relationships: state.relationships.map(relationship => relationshipSelected(action.selection, relationship.id) ? setType(relationship, action.relationshipType) : relationship)
      }

    case 'DUPLICATE_NODES_AND_RELATIONSHIPS': {
      const newNodes = state.nodes.slice();
      Object.keys(action.nodeIdMap).forEach(newNodeId => {
        const spec = action.nodeIdMap[newNodeId]
        const oldNode = state.nodes.find(n => idsMatch(n.id, spec.oldNodeId))
        const newNode = {
          id: newNodeId,
          position: spec.position,
          caption: oldNode.caption,
          style: {...oldNode.style},
          labels: [...oldNode.labels],
          properties: {...oldNode.properties},
          ...(isRdf(state) && {layer: oldNode.layer, ...nameFields(oldNode)})
        }
        newNodes.push(newNode)
      })

      const newRelationships = state.relationships.slice();
      Object.keys(action.relationshipIdMap).forEach(newRelationshipId => {
        const spec = action.relationshipIdMap[newRelationshipId]
        const oldRelationship = state.relationships.find(r => idsMatch(r.id, spec.oldRelationshipId))
        const newRelationship = {
          id: newRelationshipId,
          type: oldRelationship.type,
          fromId: spec.fromId,
          toId: spec.toId,
          style: {...oldRelationship.style},
          properties: {...oldRelationship.properties},
          ...unfollowedOf(oldRelationship)
        }
        newRelationships.push(newRelationship)
      })

      return {...state, nodes: newNodes, relationships: newRelationships}
    }

    case 'IMPORT_NODES_AND_RELATIONSHIPS': {
      const newNodes = [
        ...state.nodes.filter(node => node.id !== action.replacedNodeId),
        ...action.nodes
      ]
      const newRelationships = [...state.relationships, ...action.relationships]

      return {
        ...state,
        nodes: newNodes,
        relationships: newRelationships,
        ...(isRdf(state) && action.rdf && {rdf: action.rdf})
      }
    }

    // The planner has worked out the whole result (LLD 5.09)
    case 'IMPORT_TURTLE':
      return {
        ...state,
        nodes: action.nodes,
        relationships: action.relationships,
        rdf: action.rdf
      }

    case 'REMOVE_HIDDEN_CONTENT': {
      const removed = new Set(hiddenAbout(state, action.nodeId))
      if (removed.size === 0) return state
      const hidden = state.rdf.hidden.filter(statement => !removed.has(statement))
      return {...state, rdf: withContent(state.rdf, {...state.rdf, hidden})}
    }

    case 'DELETE_NODES_AND_RELATIONSHIPS' :
      return {
        ...state,
        nodes: state.nodes.filter(node => !action.nodeIdMap[node.id]),
        relationships: state.relationships.filter(relationship => !action.relationshipIdMap[relationship.id]),
        ...(isRdf(state) && {
          rdf: deleteHiddenWith(state, state.nodes.map(node => node.id).filter(id => action.nodeIdMap[id]))
        })
      }

    case 'REVERSE_RELATIONSHIPS':
      return {
        ...state,
        relationships: state.relationships.map(relationship => relationshipSelected(action.selection, relationship.id) ? reverse(relationship) : relationship)
      }

    case 'INLINE_RELATIONSHIPS':
      return {
        ...state,
        nodes: state.nodes
          .filter(node => !action.relationshipSpecs.some(spec => spec.removeNodeId === node.id))
          .map(node => {
            const spec = action.relationshipSpecs.find(spec => spec.addPropertiesNodeId === node.id)
            if (spec) {
              let augmentedNode = node
              for (const label of spec.labels) {
                augmentedNode = addLabel(augmentedNode, label)
              }
              for (const [key, value] of Object.entries(spec.properties)) {
                augmentedNode = setProperty(augmentedNode, key, value)
              }
              return augmentedNode
            } else {
              return node
            }
          }),
        relationships: state.relationships
          .filter(relationship => !action.relationshipSpecs.some(spec =>
            spec.removeNodeId === relationship.fromId ||
            spec.removeNodeId === relationship.toId
          ))
      }

    case 'REMOVE_TYPES':
      return {
        ...state,
        relationships: state.relationships.filter(relationship => !action.relationshipIdMap[relationship.id])
      }

    case 'SET_BASE_IRI':
      return action.baseIri === state.rdf.baseIri ? state : withRdf(state, {baseIri: action.baseIri})

    case 'SET_PREFIX': {
      const {oldPrefix, prefix, namespace} = action
      const prefixes = state.rdf.prefixes
      if (oldPrefix === null) {
        return withRdf(state, {prefixes: [...prefixes, {prefix, namespace}]})
      }
      const oldEntry = prefixes.find(entry => entry.prefix === oldPrefix)
      if (!oldEntry || (oldEntry.prefix === prefix && oldEntry.namespace === namespace)) return state
      return withRdf(state, {
        prefixes: prefixes.map(entry => entry === oldEntry ? {prefix, namespace} : entry)
      })
    }

    case 'REMOVE_PREFIX':
      return withRdf(state, {
        prefixes: state.rdf.prefixes.filter(entry => entry.prefix !== action.prefix)
      })

    case 'SET_OBJECT_PROPERTY': {
      const {name, settings} = action
      const iri = nameToIri(name, state.rdf).iri
      const hasSameIri = entry => nameToIri(entry.name, state.rdf).iri === iri
      const objectProperties = state.rdf.objectProperties
      const index = objectProperties.findIndex(hasSameIri)
      if (index === -1 && !hasSettings(settings)) return state

      const others = objectProperties.filter(entry => !hasSameIri(entry))
      const isOnlyEntry = others.length === objectProperties.length - 1
      if (isOnlyEntry && sameSettings(objectProperties[index], settings)) return state

      if (hasSettings(settings)) {
        others.splice(index === -1 ? others.length : index, 0, {...settings, name})
      }
      return withRdf(state, {objectProperties: others})
    }

    case 'GETTING_GRAPH_SUCCEEDED':
      return action.storedGraph

    default:
      return state
  }
}

const sameArrows = (graph, others) =>
  graph.relationships.length === others.relationships.length &&
  graph.relationships.every((relationship, i) => {
    const other = others.relationships[i]
    return ['id', 'type', 'fromId', 'toId'].every(key => relationship[key] === other[key])
  })

// The actions that take classes out of separate domain and range statements (LLD 5.10)
const deletingActionTypes = ['DELETE_NODES_AND_RELATIONSHIPS', 'REMOVE_PROPERTY', 'MERGE_NODES']

// In RDF, no action can leave an invalid or double type (LLD 5.05), and a predicate or a
// direction that stays the same is no change
const graph = (state = newGraph(RDF), action) => {
  const newState = changeGraph(state, action)
  if (newState === state || !isRdf(newState)) return newState

  const validState = withValidTypeArrows(newState)
  if (deletingActionTypes.includes(action.type)) return withoutDeleted(state, validState)

  const setsArrows = action.type === 'SET_RELATIONSHIP_TYPE' || action.type === 'REVERSE_RELATIONSHIPS'
  return setsArrows && sameArrows(state, validState) ? state : validState
}

export default undoable(graph, {
  filter: action => action.category === 'GRAPH',
  groupBy: groupByActionTypes('MOVE_NODES')
})