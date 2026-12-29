import React, {Component} from 'react';
import {themes} from "../model/themes";
import {renderSvgDom} from "../graphics/utils/offScreenSvgRenderer";
import {constructGraphFromFile} from "../storage/constructGraphFromFile";
import convert from "react-from-dom";
import {RDF} from "../model/rdf/notation";

export default class ThemeCards extends Component {

  // The cards differ between the two notations only
  shouldComponentUpdate(nextProps) {
    return nextProps.rdf !== this.props.rdf
  }

  render() {
    const offered = themes.filter(theme => this.props.rdf || theme.graph.notation !== RDF)
    const cards = offered.map(theme => {
      const graph = constructGraphFromFile(theme.graph).graph
      const svgDom = renderSvgDom(graph)
      svgDom.style.width = '100%'
      svgDom.style.position = 'relative'
      svgDom.style.top = '50%'
      svgDom.style.transform = 'translateY(-50%)'
      // The tables of an RDF example are higher than a card at its width
      if (theme.graph.rdf?.classTables) {
        svgDom.style.maxHeight = '100%'
      }

      return (
        <div key={theme.name} style={{
          paddingBottom: '10px'
        }}>
          <div style={{
            height: 230,
            padding: 10,
            border: '1px solid #1B1C1D',
            borderRadius: '4px',
            overflow: 'hidden',
            cursor: 'pointer',
            backgroundColor: theme.graph.style['background-color']
          }} onClick={() => this.props.onApplyTheme(theme.graph.style, theme.graph.rdf?.classTables === true)}>
            {convert(svgDom)}
          </div>
          <div style={{
            fontSize: '13px',
            fontWeight: 'bold'
          }}>{theme.name}</div>
        </div>
      );
    })

    return (
      <React.Fragment>
        {cards}
      </React.Fragment>
    )
  }
}
