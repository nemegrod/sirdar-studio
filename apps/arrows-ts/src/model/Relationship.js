// The style keys that a type arrow does not follow, in RDF only (LLD 5.11)
export const unfollowedOf = ({unfollowed}) => unfollowed ? {unfollowed} : {}

export const setType = (relationship, type) => {
  return {
    id: relationship.id,
    type,
    style: relationship.style,
    properties: relationship.properties,
    fromId: relationship.fromId,
    toId: relationship.toId,
    ...unfollowedOf(relationship)
  }
}

export const reverse = relationship => {
  return {
    id: relationship.id,
    type: relationship.type,
    style: relationship.style,
    properties: relationship.properties,
    toId: relationship.fromId,
    fromId: relationship.toId,
    ...unfollowedOf(relationship)
  }
}

export const isRelationship = entity =>
  entity.hasOwnProperty('type') && entity.hasOwnProperty('fromId') && entity.hasOwnProperty('toId')

export const otherNodeId = (relationship, nodeId) => {
  if (relationship.fromId === nodeId) {
    return relationship.toId
  }
  if (relationship.toId === nodeId) {
    return relationship.fromId
  }
  return undefined
}