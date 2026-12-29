import React, {Component} from 'react';

export class PropertyKeyEditor extends Component {

  input = React.createRef()
  typed = null

  handleChange = (e) => {
    this.typed = {text: e.target.value, caret: e.target.selectionStart}
    this.props.onSetPropertyKey(e.target.value)
  }

  // In RDF the typed key can come back with other spaces at its end, and the
  // browser then moves the caret behind them
  componentDidUpdate() {
    const {text} = this.props
    if (this.typed && text !== this.typed.text && text.trimEnd() === this.typed.text.trimEnd()) {
      this.input.current.setSelectionRange(this.typed.caret, this.typed.caret)
    }
    this.typed = null
  }

  render() {
    const padding = 10
    return (
      <input
        ref={this.input}
        value={this.props.text}
        onKeyDown={this.props.onKeyDown}
        onChange={this.handleChange}
        style={{
          position: 'absolute',
          padding: 0,
          left: this.props.left - padding,
          top: this.props.top,
          width: this.props.width + padding,
          height: this.props.font.fontSize * 1.2,
          outline: 'none',
          border: 'none',
          background: 'transparent',
          textAlign: 'right',
          ...this.props.font,
          lineHeight: 1.2,
          ...this.props.fieldStyle
        }}
      >
      </input>
    )
  }
}