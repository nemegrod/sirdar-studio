import React from 'react'
import {Label, Icon, Form} from 'semantic-ui-react'
import {ASSETS, ONTOLOGY} from '../model/rdf/layers'

const counterPills = (counters, onSelect, color) => {
  const parts = []

  const pushCounterPill = ({ids, name, entityType, iconName}) => {
    const length = ids.length

    const selectOneEntityType = () => {
      const entities = ids.map(id => ({id, entityType}))
      onSelect(entities)
    }

    switch (length) {
      case 0:
        break

      default:
        parts.push(
          <Label
            as='a'
            key={name}
            size='large'
            color={color}
            onClick={selectOneEntityType}>
            <Icon name={iconName}/>
            {name + ':'}
            <Label.Detail>{length}</Label.Detail>
          </Label>
        )
        break
    }
  }

  counters.forEach(pushCounterPill)

  return (
    <Form.Field>
      {parts}
    </Form.Field>
  )
}

const relationshipCounter = (ids, name) =>
  ({ids, name, entityType: 'relationship', iconName: 'long arrow alternate right'})

const nodeCounter = (ids, name) =>
  ({ids, name, entityType: 'node', iconName: 'circle'})

export const renderCounters = (nodeIds, relationshipIds, onSelect, color) =>
  counterPills([
    nodeCounter(nodeIds, 'nodes'),
    relationshipCounter(relationshipIds, 'relationships')
  ], onSelect, color)

// The counters of an RDF diagram (UX-I1). `nodes` have their layer.
export const renderRdfCounters = (nodes, relationshipIds, onSelect, color) => {
  const idsIn = layer => nodes.filter(node => node.layer === layer).map(node => node.id)
  return counterPills([
    nodeCounter(idsIn(ONTOLOGY), 'classes'),
    nodeCounter(idsIn(ASSETS), 'individuals'),
    relationshipCounter(relationshipIds, 'arrows')
  ], onSelect, color)
}
