import React, {Component} from 'react'
import {Button, Table, Icon} from 'semantic-ui-react'
import {getStyleEditorComponent} from "./editors/editorFactory";

export class StyleRow extends Component {

  constructor(props) {
    super(props);
    this.state = {
      mouseOver: false
    }
  }

  onMouseEnter = () => {
    this.setState({
      mouseOver: true
    })
  }

  onMouseLeave = () => {
    this.setState({
      mouseOver: false
    })
  }

  // The button goes away with the own setting, so the focus moves to the editor in its row
  onUseClassValue = (event) => {
    this.rowToFocus = event.currentTarget.closest('tr')
    this.props.onDeleteStyle()
  }

  componentDidUpdate() {
    if (this.rowToFocus && !this.props.undoTitle) {
      this.rowToFocus.querySelector('input, [role="listbox"]')?.focus()
      this.rowToFocus = null
    }
  }

  render = () => {
    const { styleKey, styleValue, styleValuePlaceholder, specialised, cachedImages, onValueChange, onDeleteStyle, onNext, setFocusHandler} = this.props
    const { canFollowClass, sourceText, undoTitle } = this.props

    const handleKeyPress = (evt) => {
      if (evt.key === 'Enter') {
        onNext()
      }
    }

    return (
      <Table.Row onMouseEnter={this.onMouseEnter} onMouseLeave={this.onMouseLeave} positive={specialised}
                 data-own-keys={canFollowClass ? true : undefined}>
        <Table.Cell width={3} collapsing style={{padding: 0}}>
          <div
            style={{
              textAlign: 'right'
            }}
          >{styleKey}:</div>
        </Table.Cell>
        <Table.Cell width={3}>
          {getStyleEditorComponent(styleKey, styleValue, styleValuePlaceholder, cachedImages, onValueChange, handleKeyPress, setFocusHandler, canFollowClass)}
          {sourceText ? (
            <div style={{maxWidth: '10em', fontSize: '0.9em', color: '#666', overflowWrap: 'anywhere'}}>{sourceText}</div>
          ) : null}
        </Table.Cell>
        <Table.Cell width={1}>
          {undoTitle ? (
            <Button
              type="button"
              basic
              size="mini"
              icon="undo"
              aria-label={undoTitle}
              title={undoTitle}
              style={{margin: 0, padding: 4}}
              onClick={this.onUseClassValue}
            />
          ) : (
            <Icon
              style={{visibility: specialised ? 'visible' : 'hidden'}}
              name="undo"
              onClick={onDeleteStyle}
            />
          )}
        </Table.Cell>
      </Table.Row>
    )
  }
}