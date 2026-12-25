import {ActionTypes} from "redux-undo";
import {firstNodeId} from "../model/Graph";
import {RDF} from "../model/rdf/notation";

const allEntitiesSelected = (oldEntities, newEntities) => {
  return newEntities.every(newEntity =>
    oldEntities.some(oldEntity =>
      entitiesMatch(oldEntity, newEntity)
    )
  )
}

const entitiesMatch = (entity1, entity2) => (
  entity1.entityType === entity2.entityType &&
  entity1.id === entity2.id
)

const toggleEntities = (oldEntities, newEntities, mode) => {
  if (mode === 'at-least' && allEntitiesSelected(oldEntities, newEntities)) {
    return oldEntities
  }

  switch (mode) {
    case 'xor':
      return oldEntities
        .filter(oldEntity => {
          return !newEntities.some(newEntity =>
            entitiesMatch(oldEntity, newEntity)
          )
        }).concat(newEntities.filter(newEntity => {
          return !oldEntities.some(oldEntity =>
            entitiesMatch(oldEntity, newEntity)
          )
        }))
    case 'or':
      return oldEntities
        .concat(newEntities.filter(newEntity => {
          return !oldEntities.some(oldEntity =>
            entitiesMatch(oldEntity, newEntity)
          )
        }))

    case 'replace':
    case 'at-least':
      return newEntities
  }
}

// A new RDF diagram starts with its individual selected (FR-037)
const newRdfDiagram = {
  editing: undefined,
  entities: [{entityType: 'node', id: firstNodeId}]
}

export default function selection(state = newRdfDiagram, action) {
  switch (action.type) {
    case 'ACTIVATE_EDITING':
      return {
        editing: action.editing,
        entities: toggleEntities(state.entities, [action.editing], 'at-least')
      }

    case 'DEACTIVATE_EDITING':
      return {
        editing: undefined,
        entities: state.entities
      }

    case 'TOGGLE_SELECTION':
      const entities = toggleEntities(state.entities, action.entities, action.mode)
      let editing = undefined
      if (state.editing && entities.some(selectedEntity => entitiesMatch(selectedEntity, state.editing))) {
        editing = state.editing
      }
      return {
        editing,
        entities
      }

    case 'NEW_LOCAL_STORAGE_DIAGRAM':
      return action.notation === RDF ? newRdfDiagram : {
        editing: undefined,
        entities: []
      }

    case 'CLEAR_SELECTION':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'GETTING_GRAPH_SUCCEEDED':
    case 'DELETE_NODES_AND_RELATIONSHIPS' :
    case ActionTypes.UNDO:
    case ActionTypes.REDO:
      return {
        editing: undefined,
        entities: []
      }
    case 'CREATE_NODE': {
      return {
        editing: undefined,
        entities: [{
          entityType: 'node',
          id: action.newNodeId
        }]
      }
    }
    case 'CREATE_NODES_AND_RELATIONSHIPS': {
      return {
        editing: undefined,
        entities: action.targetNodeIds.map(targetNodeId => ({
          entityType: 'node',
          id: targetNodeId
        }))
      }
    }
    case 'CONNECT_NODES': {
      return {
        editing: undefined,
        entities: action.newRelationshipIds.map(newRelationshipId => ({
          entityType: 'relationship',
          id: newRelationshipId
        }))
      }
    }
    case 'DUPLICATE_NODES_AND_RELATIONSHIPS' :
      return {
        editing: undefined,
        entities: [
          ...Object.keys(action.nodeIdMap).map(nodeId => ({
            entityType: 'node',
            id: nodeId
          })),
          ...Object.keys(action.relationshipIdMap).filter(relId => !action.relationshipIdMap[relId].hidden).map(relId => ({
            entityType: 'relationship',
            id: relId
          }))
        ]
      }
    case 'MERGE_NODES':
      return {
        editing: undefined,
        entities: action.mergeSpecs.map(spec => ({
          entityType: 'node',
          id: spec.survivingNodeId
        }))
      }
    case 'INLINE_RELATIONSHIPS':
      return {
        editing: undefined,
        entities: action.relationshipSpecs.map(spec => ({
          entityType: 'node',
          id: spec.addPropertiesNodeId
        }))
      }
    case 'IMPORT_NODES_AND_RELATIONSHIPS':
      return {
        editing: undefined,
        entities: [
          ...action.nodes.map(node => ({
            entityType: 'node',
            id: node.id
          })),
          ...action.relationships.map(relationship => ({
            entityType: 'relationship',
            id: relationship.id
          }))
        ]
      }
    case 'IMPORT_TURTLE':
      return {
        editing: undefined,
        entities: [
          ...action.newNodeIds.map(id => ({
            entityType: 'node',
            id
          })),
          ...action.newRelationshipIds.map(id => ({
            entityType: 'relationship',
            id
          }))
        ]
      }
    case 'OPEN_QUICK_PICK':
      return {
        editing: undefined,
        entities: action.relationshipIds.map(relationshipId => ({
          entityType: 'relationship',
          id: relationshipId
        }))
      }
    case 'SET_LAYERS': {
      const isHidden = ({entityType, id}) =>
        (entityType === 'relationship' ? action.hiddenRelationshipIds : action.hiddenNodeIds).includes(id)
      return {
        editing: state.editing && isHidden(state.editing) ? undefined : state.editing,
        entities: state.entities.filter(entity => !isHidden(entity))
      }
    }
    default:
      return state
  }
}