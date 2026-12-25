import React from 'react'
import {Form} from 'semantic-ui-react'
import {EditOnlyButton} from "./EditOnlyButton"
import {selectedNodeIds, selectedNodes, selectedRelationshipIds, selectedRelationships} from "../model/selection";
import {isRdf} from "../model/rdf/notation";
import {resolveArrows} from "../model/rdf/predicates";

export const DetailToolbox = (props) => {
  const rdf = isRdf(props.graph)
  const hasTypeArrow = rdf && resolveArrows(props.graph).some(
    ({id, kind}) => kind === 'type' && selectedRelationshipIds(props.selection).includes(id)
  )
  const spansLayers = rdf && new Set(
    selectedNodes(props.graph, props.selection).map(node => node.layer)
  ).size > 1

  const relationshipToolboxItems = (
    <EditOnlyButton
      viewModeActive={props.viewModeActive}
      floated='right'
      size='small'
      icon="exchange"
      content='Reverse'
      disabledTitle={hasTypeArrow ? 'A type always points from the individual to the class' : undefined}
      onClick={() => props.onReverseRelationships(props.selection)}/>
  )

  const mergeNodesButton = (
    <EditOnlyButton
      viewModeActive={props.viewModeActive}
      floated='right'
      size='small'
      icon="crosshairs"
      content='Merge'
      disabledTitle={spansLayers ? 'Classes merge only with classes, and individuals only with individuals' : undefined}
      onClick={() => props.onMergeNodes(props.selection)}/>
  )

  const inlineRelationshipButton = (
    <EditOnlyButton
      viewModeActive={props.viewModeActive}
      floated='right'
      size='small'
      icon="columns"
      content='Inline'
      onClick={() => props.onInlineRelationships(props.selection)}/>
  )

  const selectionToolboxItems = [
    <EditOnlyButton
      viewModeActive={props.viewModeActive}
      floated='right'
      size='small'
      icon="trash alternate outline"
      content='Delete'
      onClick={props.onDelete}/>,
    <EditOnlyButton
      viewModeActive={props.viewModeActive}
      floated='right'
      size='small'
      icon="clone outline"
      content='Duplicate'
      onClick={props.onDuplicate}/>,
  ]

  const someRelationshipsSelected = selectedRelationshipIds(props.selection).length > 0
  const showMergeNodesButton = shouldShowMergeNodesButton(props.graph, props.selection)
  const showInlineRelationshipsButton = !rdf && shouldShowInlineRelationshipsButton(props.graph, props.selection)

  const buttons = (
    <>
      {selectionToolboxItems}
      {someRelationshipsSelected ? relationshipToolboxItems : null}
      {showMergeNodesButton ? mergeNodesButton : null}
      {showInlineRelationshipsButton ? inlineRelationshipButton : null}
    </>
  )

  return (
    <Form.Field>
      {props.heading ? (
        // The buttons stay together and go below a heading that they do not fit beside
        <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8}}>
          <strong>{props.heading}</strong>
          <div style={{marginLeft: 'auto'}}>{buttons}</div>
        </div>
      ) : buttons}
    </Form.Field>
  )
}

const shouldShowMergeNodesButton = (graph, selection) => {
  return selectedNodeIds(selection).length > 1 && selectedRelationshipIds(selection).length === 0
}

const shouldShowInlineRelationshipsButton = (graph, selection) => {
  // only relationships selected
  if (selectedRelationshipIds(selection).length < 1 || selectedNodeIds(selection).length > 0) {
    return false
  }

  // disjoint source and target node sets
  const sourceNodeIds = new Set()
  const targetNodeIds = new Set()
  for (const relationship of selectedRelationships(graph, selection)) {
    sourceNodeIds.add(relationship.fromId)
    targetNodeIds.add(relationship.toId)
  }
  const intersection = new Set([...sourceNodeIds].filter(x => targetNodeIds.has(x)))
  if (intersection.size > 0) {
    return false
  }

  // all target nodes have labels or properties
  for (const targetNodeId of targetNodeIds) {
    const targetNode = graph.nodes.find(node => node.id === targetNodeId)
    if (targetNode.labels.length === 0 && Object.entries(targetNode.properties).length === 0) {
      return false
    }
  }

  return true
}