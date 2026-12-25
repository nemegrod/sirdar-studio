import React, { Component } from 'react'
import {Form} from 'semantic-ui-react'
import {EditOnlyButton} from "./EditOnlyButton"

export class GeneralToolbox extends Component {

  constructor(props) {
    super(props)
  }

  render () {
    const toolboxItems = (
      <EditOnlyButton
        viewModeActive={this.props.viewModeActive}
        primary
        floated='right'
        size='small'
        icon="circle"
        content={this.props.addLabel || 'Add Node'}
        onClick={this.props.onPlusNodeClick}/>
    )

    return (
      <Form.Field>
        {toolboxItems}
      </Form.Field>
    )
  }
}