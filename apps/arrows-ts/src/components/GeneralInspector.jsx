import React, {Component} from 'react'
import {Segment, Form, Button, ButtonGroup, Divider} from 'semantic-ui-react'
import {GeneralToolbox} from "./GeneralToolbox";
import GeneralStyling from "./GeneralStyling";
import ThemeCards from "./ThemeCards";
import {renderCounters, renderRdfCounters} from "./EntityCounters";
import {NamespacesSection} from "./NamespacesSection";
import HiddenContentSection from "./HiddenContentSection";
import {isRdf} from "../model/rdf/notation";
import {ASSETS} from "../model/rdf/layers";

export default class GeneralInspector extends Component {
  render() {
    const {graph, onSaveGraphStyle, cachedImages, onApplyTheme, styleMode, onSelect} = this.props
    const {diagram, rdfLayers, viewModeActive} = this.props
    const rdf = isRdf(diagram)

    const hasContent = graph.nodes.length + graph.relationships.length > 0
    const relationshipIds = graph.relationships.map(relationship => relationship.id)

    const styleContent = styleMode === 'customize' ?
      <GeneralStyling graph={graph} onSaveGraphStyle={onSaveGraphStyle} cachedImages={cachedImages}/> :
      <ThemeCards rdf={rdf} onApplyTheme={onApplyTheme}/>

    return (
      <React.Fragment>
        <Segment basic style={{margin: 0}}>
          <Form style={{textAlign: 'left'}}>
            <Form.Field key='_selected'>
              <label>{rdf
                ? (hasContent ? 'Diagram:' : 'Empty diagram')
                : (hasContent ? 'Graph:' : 'Empty graph')}</label>
              {rdf
                ? renderRdfCounters(graph.nodes, relationshipIds, onSelect, null)
                : renderCounters(graph.nodes.map(node => node.id), relationshipIds, onSelect, null)}
            </Form.Field>
            <GeneralToolbox
              addLabel={rdf ? (rdfLayers.active === ASSETS ? 'Add individual' : 'Add class') : undefined}
              onPlusNodeClick={this.props.onPlusNodeClick}
              viewModeActive={viewModeActive}/>
            {rdf ? (
              <NamespacesSection
                diagram={diagram}
                onSetBaseIri={this.props.onSetBaseIri}
                onSetPrefix={this.props.onSetPrefix}
                onRemovePrefix={this.props.onRemovePrefix}
              />
            ) : null}
            {rdf ? (
              <HiddenContentSection
                diagram={diagram}
                nodeId={null}
                viewModeActive={viewModeActive}
              />
            ) : null}
            <Divider
              key='StyleDivider'
              horizontal
              clearing
              style={{paddingTop: 50}}
            >Style</Divider>
            <div style={{
              clear: 'both',
              textAlign: 'center',
              paddingBottom: 20
            }}>
              <ButtonGroup>
                <Button
                  onClick={this.props.onStyleTheme}
                  active={styleMode === 'theme'}
                  secondary={styleMode === 'theme'}
                >Theme</Button>
                <Button
                  onClick={this.props.onStyleCustomize}
                  active={styleMode === 'customize'}
                  secondary={styleMode === 'customize'}
                >Customize</Button>
              </ButtonGroup>
            </div>
            {styleContent}
          </Form>
        </Segment>
      </React.Fragment>
    )
  }

}