import React, {Component} from 'react';
import {Modal, Button, Tab} from 'semantic-ui-react'
import ExportPngPanel from "./ExportPngPanel";
import ExportCypherPanel from "./ExportCypherPanel";
import ExportSvgPanel from "./ExportSvgPanel";
import ExportJsonPanel from "./ExportJsonPanel";
import ExportGraphQLPanel from "./ExportGraphQLPanel";
import ExportUrlPanel from "./ExportUrlPanel";
import ExportTurtlePanel from "./ExportTurtlePanel";
import {ExportInclusion} from "./ExportInclusion";
import {exportFormats, openingFormat} from "./exportFormats";
import {saveFavoriteExportFormat} from "../actions/localStorage";

const menuItems = {
  png: 'PNG',
  svg: 'SVG',
  turtle: 'Turtle',
  cypher: 'Cypher',
  json: 'JSON',
  url: 'URL',
  graphql: 'GraphQL'
}

class ExportModal extends Component {

  constructor(props) {
    super(props)
    this.state = {
      activeFormat: openingFormat(props.notation),
      pictureGraph: props.getPictureGraph()
    }
  }

  onCancel = () => {
    this.props.onCancel()
  }

  handleTabChange = (e, { activeIndex }) => {
    const activeFormat = exportFormats(this.props.notation)[activeIndex]
    this.setState({activeFormat})
    saveFavoriteExportFormat(activeFormat)
  }

  renderPanel = format => {
    const { graph, cachedImages, diagramName, shownLayers } = this.props
    const { pictureGraph } = this.state
    switch (format) {
      case 'png':
        return <ExportPngPanel graph={pictureGraph} cachedImages={cachedImages} diagramName={diagramName}/>
      case 'svg':
        return <ExportSvgPanel graph={pictureGraph} cachedImages={cachedImages} diagramName={diagramName}/>
      case 'turtle':
        return <ExportTurtlePanel graph={graph} shownLayers={shownLayers} diagramName={diagramName}/>
      case 'cypher':
        return <ExportCypherPanel graph={graph}/>
      case 'json':
        return <ExportJsonPanel graph={graph} diagramName={diagramName}/>
      case 'url':
        return <ExportUrlPanel graph={graph} diagramName={diagramName}/>
      case 'graphql':
        return <ExportGraphQLPanel graph={graph} diagramName={diagramName}/>
    }
  }

  render() {
    const { notation, shownLayers, viewModeActive } = this.props
    const formats = exportFormats(notation)
    const panes = formats.map(format => ({
      menuItem: menuItems[format],
      render: () => (
        <Tab.Pane attached={false}>
          <ExportInclusion
            format={format}
            notation={notation}
            shownLayers={shownLayers}
            viewModeActive={viewModeActive}
          />
          {this.renderPanel(format)}
        </Tab.Pane>
      )
    }))

    return (
      <Modal
        size="large"
        centered={false}
        open={true}
        onClose={this.onCancel}
      >
        <Modal.Header>Export</Modal.Header>
        <Modal.Content scrolling>
          <Tab
            menu={{secondary: true}}
            panes={panes}
            activeIndex={formats.indexOf(this.state.activeFormat)}
            onTabChange={this.handleTabChange}
          />
        </Modal.Content>
        <Modal.Actions>
          <Button
            onClick={this.onCancel}
            content="Done"
          />
        </Modal.Actions>
      </Modal>
    )
  }
}

export default ExportModal