import React, {Component} from 'react'
import {Segment, Divider, Form, Input, ButtonGroup, Button} from 'semantic-ui-react'
import {commonValue} from "../model/values"
import {selectedNodeIds, selectedRelationshipIds, selectedRelationships} from "../model/selection"
import {combineProperties, combineStyle, summarizeProperties} from "../model/properties"
import {renderCounters, renderRdfCounters} from "./EntityCounters";
import PropertyTable from "./PropertyTable"
import StyleTable from "./StyleTable"
import { DetailToolbox } from "./DetailToolbox"
import {categoriesPresent, styleAttributeGroups} from "../model/styling";
import {combineLabels, summarizeLabels} from "../model/labels";
import LabelTable from "./LabelTable";
import {CaptionInspector} from "./CaptionInspector";
import {graphsDifferInMoreThanPositions} from "../model/Graph";
import {isRdf} from "../model/rdf/notation";
import {ASSETS, ONTOLOGY} from "../model/rdf/layers";
import {styleSource, withClassStyles} from "../model/rdf/classStyle";
import {drawnNode} from "../model/rdf/nodeNames";
import {TypesSection} from "./TypesSection";
import {CommonLabelField, NodeNameFields} from "./NodeNameFields";
import {RdfsSection} from "./RdfsSection";
import {TextRows} from "./TextRows";
import {ClassPropertiesSection} from "./ClassPropertiesSection";
import {IndividualPropertiesSection} from "./IndividualPropertiesSection";
import HiddenContentSection from "./HiddenContentSection";
import {PredicateField} from "./PredicateField";
import {ObjectPropertySection} from "./ObjectPropertySection";

const duplicatePropertyText = 'This property is already in the list. Choose another name.'

const nodeKind = (layers, count) => {
  if (layers.size > 1) return 'Classes and individuals'
  if (layers.has(ONTOLOGY)) return count > 1 ? 'Classes' : 'Class'
  return count > 1 ? 'Individuals' : 'Individual'
}

// The heading of the panel of an RDF diagram (UX-I1)
const rdfHeading = (layers, nodeCount, arrowCount) => {
  if (nodeCount === 0) return arrowCount > 1 ? 'Arrows' : 'Arrow'
  return arrowCount === 0 ? nodeKind(layers, nodeCount) : 'Selection'
}

export default class DetailInspector extends Component {
  constructor(props) {
    super(props)
    // The section of the individual's values asks these for a row
    this.commentRows = React.createRef()
    this.rdfsSection = React.createRef()
  }

  shouldComponentUpdate(nextProps, nextState, nextContext) {
    return nextProps.inspectorVisible && (
      graphsDifferInMoreThanPositions(this.props.graph, nextProps.graph) ||
      this.props.selection !== nextProps.selection ||
      this.props.viewModeActive !== nextProps.viewModeActive ||
      this.props.rdfLayers !== nextProps.rdfLayers ||
      graphsDifferInMoreThanPositions(this.props.diagram, nextProps.diagram) ||
      // Not looked at by graphsDifferInMoreThanPositions
      this.props.diagram.rdf !== nextProps.diagram.rdf ||
      this.props.cachedImages !== nextProps.cachedImages
    )
  }

  moveCursorToEnd(e) {
    const temp_value = e.target.value
    e.target.value = ''
    e.target.value = temp_value
    e.target.select()
  }

  componentDidUpdate (prevProps) {
    if (this.props.inspectorVisible && !prevProps.inspectorVisible) {
      this.captionInput && this.captionInput.focus()
    }
  }

  render() {
    const {selection, graph, onSaveCaption, onSaveType, onDuplicate, onDelete} = this.props
    const {reverseRelationships, inlineRelationships, mergeNodes, selectedNodes, onSelect, viewModeActive} = this.props
    const {onConvertCaptionsToLabels, onConvertCaptionsToPropertyValues} = this.props
    const {onAddLabel, onRenameLabel, onRemoveLabel} = this.props
    const {onSaveArrowsPropertyValue, onDeleteArrowsProperty} = this.props
    const {onMergeOnValues, onSavePropertyKey, onSavePropertyValue, onDeleteProperty} = this.props
    const {diagram, onAddTypes, onRemoveTypes, onSetObjectProperty} = this.props
    const {onSetIri, onSetLanguage, onRemoveFirstLabel, onAddSuperclass} = this.props
    const rdf = isRdf(diagram)
    const fields = []

    const relationships = selectedRelationships(graph, selection)
    const entities = [...selectedNodes, ...relationships];
    const selectionIncludes = {
      nodes: selectedNodes.length > 0,
      relationships: relationships.length > 0
    }

    if (!rdf) {
      fields.push((
        <Divider
          key='DataDivider'
          horizontal
          clearing
          style={{paddingTop: 50}}
        >Data</Divider>
      ))
    }

    const layers = new Set(rdf ? selectedNodes.map(node => node.layer) : [])
    const onlyClasses = layers.size === 1 && layers.has(ONTOLOGY)
    const onlyIndividuals = layers.size === 1 && layers.has(ASSETS)

    // One class or individual and nothing else (UX-I12)
    const oneNode = rdf && selection.entities.length === 1 && selectedNodes.length === 1

    // One class or individual has its IRI, labels and comments as rows
    let textRows
    if (oneNode) {
      const node = diagram.nodes.find(({id}) => id === selectedNodes[0].id)
      textRows = {
        diagram,
        node,
        onSetProperty: (key, value) => onSavePropertyValue(selection, key, value),
        onDeleteProperty: (key) => onDeleteProperty(selection, key),
        onSetCaption: (caption, language) => onSaveCaption(selection, caption, language),
        onSetLanguage: (language) => onSetLanguage(node.id, language),
        onRemoveFirstLabel: () => onRemoveFirstLabel(node.id)
      }
      fields.push(
        <NodeNameFields
          key={`iri-${node.id}`}
          diagram={diagram}
          node={node}
          onSetIri={(iri) => onSetIri(node.id, iri)}
        />,
        <TextRows key={`labels-${node.id}`} name='rdfs:label' {...textRows}/>
      )
    }

    if (selectionIncludes.nodes && !selectionIncludes.relationships && !rdf) {
      const value = commonValue(selectedNodes.map((node) => node.caption));

      fields.push(
        <CaptionInspector
          key='caption'
          value={value}
          onSaveCaption={(caption) => onSaveCaption(selection, caption)}
          onConvertCaptionsToLabels={onConvertCaptionsToLabels}
          onConvertCaptionsToPropertyValues={onConvertCaptionsToPropertyValues}
        />
      )
    }

    if (rdf && !oneNode && selectionIncludes.nodes && !selectionIncludes.relationships) {
      const ids = selectedNodes.map(node => node.id)
      fields.push(
        <CommonLabelField
          key={`label-${ids.join(',')}`}
          diagram={diagram}
          nodes={diagram.nodes.filter(({id}) => ids.includes(id))}
          onSetLabel={(label) => onSaveCaption(selection, label)}
        />
      )
    }

    if (onlyIndividuals) {
      const individualIds = selectedNodes.map(node => node.id)
      fields.push(
        <TypesSection
          key={`types-${individualIds.join(',')}`}
          diagram={diagram}
          individualIds={individualIds}
          viewModeActive={viewModeActive}
          onAddTypes={onAddTypes}
          onRemoveTypes={onRemoveTypes}
        />
      )
    }

    if (selectionIncludes.nodes && !rdf) {
      const labels = combineLabels(selectedNodes)
      const labelSummary = summarizeLabels(entities, graph)

      fields.push(
        <LabelTable
          key='labels'
          labels={labels}
          labelSummary={labelSummary}
          onAddLabel={(label) => onAddLabel(selection, label)}
          onRenameLabel={(oldLabel, newLabel) => onRenameLabel(selection, oldLabel, newLabel)}
          onRemoveLabel={(label) => onRemoveLabel(selection, label)}
        />
      )
    }

    if (rdf && selectionIncludes.relationships && !selectionIncludes.nodes) {
      const relationshipIds = relationships.map(relationship => relationship.id)
      const key = relationshipIds.join(',')
      fields.push(
        <PredicateField
          key={`predicate-${key}`}
          diagram={diagram}
          relationshipIds={relationshipIds}
          onChoose={(name) => onSaveType(selection, name)}
        />,
        <ObjectPropertySection
          key={`object-property-${key}`}
          diagram={diagram}
          relationshipIds={relationshipIds}
          onChange={onSetObjectProperty}
        />
      )
    }

    if (!rdf && selectionIncludes.relationships && !selectionIncludes.nodes) {
      const commonType = commonValue(relationships.map((relationship) => relationship.type))

      fields.push(
        <Form.Field key='_type'>
          <label>Type</label>
          <Input value={commonType || ''}
                 onChange={(event) => onSaveType(selection, event.target.value)}
                 placeholder={commonType === undefined ? '<multiple types>' : null}/>
        </Form.Field>
      )
    }

    if (oneNode) {
      const {node, onSetProperty, onDeleteProperty: onDeleteNodeProperty} = textRows
      const common = {diagram, node, viewModeActive, onSetProperty, onDeleteProperty: onDeleteNodeProperty}
      fields.push(
        <TextRows
          key={`comments-${node.id}`}
          ref={this.commentRows}
          name='rdfs:comment'
          {...textRows}
        />,
        <RdfsSection
          key={`rdfs-${node.id}`}
          ref={this.rdfsSection}
          {...common}
          onAddSuperclass={(superclassId) => onAddSuperclass(node.id, superclassId)}
          onRemoveTypes={onRemoveTypes}
        />,
        node.layer === ONTOLOGY ? (
          <ClassPropertiesSection
            key={`datatype-${node.id}`}
            {...common}
            onRenameProperty={(oldKey, newKey) => onSavePropertyKey(selection, oldKey, newKey)}
          />
        ) : (
          <IndividualPropertiesSection
            key={`datatype-${node.id}`}
            {...common}
            onAddRdfs={(name) => name === 'rdfs:comment'
              ? this.commentRows.current.addRow()
              : this.rdfsSection.current.addRow(name)}
          />
        )
      )
    }

    // RDF arrows have no properties. One class or individual has its own sections.
    const propertyEntities = rdf ? (oneNode ? [] : selectedNodes) : entities

    if (propertyEntities.length > 0) {
      const properties = combineProperties(propertyEntities)
      const propertySummary = summarizeProperties(propertyEntities, graph)

      fields.push(
        <PropertyTable key={`properties-${propertyEntities.map(entity => entity.id).join(',')}`}
                       {...(rdf && {
                         title: 'Datatype properties',
                         columns: ['Property', onlyClasses ? 'Range' : 'Value'],
                         duplicateText: duplicatePropertyText,
                         separator: '',
                         keysTitle: 'other properties'
                       })}
                       properties={properties}
                       propertySummary={propertySummary}
                       viewModeActive={viewModeActive}
                       onMergeOnValues={(propertyKey) => onMergeOnValues(selection, propertyKey)}
                       onSavePropertyKey={(oldPropertyKey, newPropertyKey) => onSavePropertyKey(selection, oldPropertyKey, newPropertyKey)}
                       onSavePropertyValue={(propertyKey, propertyValue) => onSavePropertyValue(selection, propertyKey, propertyValue)}
                       onDeleteProperty={(propertyKey) => onDeleteProperty(selection, propertyKey)}
        />
      )
    }

    if (oneNode) {
      fields.push(
        <HiddenContentSection
          key={`hidden-${selectedNodes[0].id}`}
          diagram={diagram}
          nodeId={selectedNodes[0].id}
          viewModeActive={viewModeActive}
        />
      )
    }

    fields.push((
      <Divider
        key='StyleDivider'
        horizontal
        clearing
        style={{paddingTop: 50}}
      >Style</Divider>
    ))

    fields.push((
      <div style={{
        clear: 'both',
        textAlign: 'center',
      }}>
        <ButtonGroup>
          <Button
            secondary
          >Customize</Button>
        </ButtonGroup>
      </div>
    ))

    // Individuals are shown with the settings that they have from their class
    const styledDiagram = withClassStyles(diagram)
    const styledNodes = styledDiagram === diagram ? selectedNodes : selectedNodes.map(node => ({
      ...node,
      style: styledDiagram.nodes.find(({id}) => id === node.id).style
    }))
    const ownStyle = combineStyle(entities)
    const style = combineStyle([...styledNodes, ...relationships])
    const styleSources = layers.has(ASSETS)
      ? (styleKey) => selectedNodes.map(node => styleSource(diagram, node.id, styleKey))
      : undefined

    const drawnNodes = rdf
      ? styledNodes.map(node => drawnNode(node, diagram.rdf))
      : styledNodes
    const relevantCategories = categoriesPresent(drawnNodes, relationships, graph)

    for (const group of styleAttributeGroups) {
      const relevantKeys = group.attributes
        .filter(attribute => relevantCategories.includes(attribute.appliesTo))
        .map(attribute => attribute.key)
      if (relevantKeys.length > 0) {
        fields.push(
          <StyleTable key={group.name + 'Style'}
                      title={group.name}
                      style={style}
                      ownStyle={ownStyle}
                      styleSources={styleSources}
                      rdf={diagram.rdf}
                      graphStyle={graph.style}
                      possibleStyleAttributes={relevantKeys}
                      cachedImages={this.props.cachedImages}
                      onSaveStyle={(styleKey, styleValue) => onSaveArrowsPropertyValue(selection, styleKey, styleValue)}
                      onDeleteStyle={(styleKey) => onDeleteArrowsProperty(selection, styleKey)}
          />
        )
      }
    }

    const disabledSubmitButtonToPreventImplicitSubmission = (
      <button type="submit" disabled style={{display: 'none'}} aria-hidden="true"/>
    )

    return (
      <React.Fragment>
        <Segment basic style={{margin: 0}}>
          <Form style={{textAlign: 'left'}}>
            {disabledSubmitButtonToPreventImplicitSubmission}
            {/* In RDF, only a selection of more than one item is counted */}
            {!rdf || selection.entities.length > 1 ? (
              <Form.Field key='_selected'>
                <label>Selection:</label>
                {rdf
                  ? renderRdfCounters(selectedNodes, selectedRelationshipIds(selection), onSelect, 'blue')
                  : renderCounters(selectedNodeIds(selection), selectedRelationshipIds(selection), onSelect, 'blue')}
              </Form.Field>
            ) : null}
            <DetailToolbox
              heading={rdf ? rdfHeading(layers, selectedNodes.length, relationships.length) : undefined}
              graph={graph}
              selection={selection}
              viewModeActive={viewModeActive}
              onReverseRelationships={reverseRelationships}
              onInlineRelationships={(selection) => {
                return inlineRelationships(selection)
              }}
              onMergeNodes={mergeNodes}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
            />
            {fields}
          </Form>
        </Segment>
      </React.Fragment>
    )
  }
}

