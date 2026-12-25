import React, {Component} from 'react'
import {Form, Dropdown} from 'semantic-ui-react'

export default class extends Component {

  render() {
    const { value, placeholder, options, onChange, followsValue } = this.props

    // A value that can change from outside is followed, so that every option can be chosen after
    // that. Focus then does not open the list, which would choose an option when it closes.
    const valueProps = followsValue ? {value, openOnFocus: false} : {defaultValue: value}

    const textAndValueOptions = options.map(value => ({
      text: value,
      value
    }))
    const trigger = (
      <span>{placeholder || value}</span>
    )
    return (
      <Form.Field>
        <Dropdown
          trigger={trigger}
          options={textAndValueOptions}
          {...valueProps}
          onChange={(e, { value }) => onChange(value)}
        />
      </Form.Field>
    )
  }
}