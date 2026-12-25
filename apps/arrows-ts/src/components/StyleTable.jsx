import React, {Component} from 'react'
import { Form, Table } from 'semantic-ui-react'
import {StyleRow} from "./StyleRow";
import {className} from "../model/rdf/nodeNames";

const sameClass = (sources) => sources.every(source => source.class.id === sources[0].class.id)

// The texts that say where the setting of the selected individuals comes from (UX-I6)
const sourceTexts = (styleKey, sources, specialised, consistent, rdf) => {
  if (specialised) {
    const own = sources.filter(({from}) => from === 'own')
    if (own.length === 0 || own.some(source => !source.class)) return {}
    return {
      undoTitle: sameClass(own)
        ? `Use the value of ${className(own[0].class, rdf)} for ${styleKey}`
        : `Use the class values for ${styleKey}`
    }
  }
  if (!consistent || sources.some(({from}) => from !== 'class')) return {}
  return {
    sourceText: sameClass(sources) ? `From ${className(sources[0].class, rdf)}` : 'From their classes'
  }
}

export default class StyleTable extends Component {
  constructor (props) {
    super(props)
    this.focusHandlers = []
  }

  static styleInput(styleKey, style, graphStyle) {
    if (style.hasOwnProperty(styleKey)) {
      switch (style[styleKey].status) {
        case 'CONSISTENT':
          return {styleValue: style[styleKey].value, styleValuePlaceholder: null}

        default:
          return {styleValue: '', styleValuePlaceholder: '<various>'}
      }
    } else {
      return {styleValue: graphStyle[styleKey], styleValuePlaceholder: null}
    }
  }

  render() {
    const { title, style, graphStyle, possibleStyleAttributes, onSaveStyle, onDeleteStyle } = this.props
    // Given when individuals are selected, whose style can come from a class
    const { ownStyle = style, styleSources, rdf } = this.props

    const existingStyleAttributes = Object.keys(style)

    const rows = []

    const onNextProperty = (nextIndex) => {
      if (nextIndex < existingStyleAttributes.length) {
        this.focusHandlers[nextIndex]()
      }
    }

    possibleStyleAttributes.forEach((styleKey, index) => {
      const specialised = ownStyle.hasOwnProperty(styleKey)
      const {styleValue, styleValuePlaceholder} = StyleTable.styleInput(styleKey, style, graphStyle)
      const {sourceText, undoTitle} = styleSources
        ? sourceTexts(styleKey, styleSources(styleKey), specialised, style[styleKey]?.status === 'CONSISTENT', rdf)
        : {}
      rows.push((
          <StyleRow
            key={styleKey}
            styleKey={styleKey}
            specialised={specialised}
            canFollowClass={!!styleSources}
            sourceText={sourceText}
            undoTitle={undoTitle}
            styleValue={styleValue}
            styleValuePlaceholder={styleValuePlaceholder}
            cachedImages={this.props.cachedImages}
            onValueChange={value => onSaveStyle(styleKey, value)}
            onDeleteStyle={() => onDeleteStyle(styleKey)}
            setFocusHandler={action => this.focusHandlers[index] = action}
            onNext={() => onNextProperty(index + 1)}
          />
        )
      )
    })

    return (
      <Form.Field key='styleTable'>
        <label>{title}</label>
        <Table compact collapsing style={{marginTop: 0}}>
          <Table.Body>
            {rows}
          </Table.Body>
        </Table>
      </Form.Field>
    )
  }
}