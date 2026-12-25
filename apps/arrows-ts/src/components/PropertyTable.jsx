import React, { Component } from 'react'
import { Form, Button, Table, Message } from 'semantic-ui-react'
import { PropertyRow } from "./PropertyRow";

const objectToList = object => Object.keys(object)
  .map(key => ({
    key,
    value: object[key]
  }))

export default class PropertyTable extends Component {
  constructor(props) {
    super(props)
    this.focusHandlers = []
    this.state = {
      local: false,
      properties: null,
      error: null,
      lastValidKey: null,
      invalidIndex: null
    }
  }

  static propertyInput(property) {
    switch (property.status) {
      case 'CONSISTENT':
        return { valueFieldValue: property.value, valueFieldPlaceHolder: null }

      case 'INCONSISTENT':
        return { valueFieldValue: '', valueFieldPlaceHolder: '<multiple values>' }

      default:
        return { valueFieldValue: '', valueFieldPlaceHolder: '<partially present>' }
    }
  }

  render() {
    // Only the panel of an RDF diagram gives these (UX-I3)
    const { title = 'Properties', columns, duplicateText = 'Duplicate properties found. Please rename the property.', separator, keysTitle } = this.props
    const { properties, propertySummary, viewModeActive, onMergeOnValues, onSavePropertyKey, onSavePropertyValue, onDeleteProperty } = this.props
    const { properties: localProperties, local, error, lastValidKey, invalidIndex } = this.state
    let propertiesList

    if (local) {
      propertiesList = localProperties
    } else {
      propertiesList = objectToList(properties)
    }

    const addEmptyProperty = () => {
      onSavePropertyValue('', '')
    }

    const onNextProperty = (nextIndex) => {
      if (nextIndex === propertiesList.length) {
        addEmptyProperty()
      } else {
        this.focusHandlers[nextIndex]()
      }
    }

    const onPropertyKeyChange = (propertyKey, value, index) => {
      if(local) {
        if(!propertiesList.find(prop => prop.key === value)) {
          // switch to global
          onSavePropertyKey(lastValidKey, value)
          this.setState({
            local: false,
            error: null,
            properties: null,
            lastValidKey: null,
            invalidIndex: null
          })
        }
      } else {
        if(propertiesList.find(prop => prop.key === value)) {
          // switch to local
          propertiesList.find(prop => prop.key === propertyKey).key = value
          this.setState({
            local: true,
            error: duplicateText,
            properties: propertiesList,
            lastValidKey: propertyKey,
            invalidIndex: index
          })
        } else {
          onSavePropertyKey(propertyKey, value)
        }
      }
    }

    const rows = propertiesList.map((prop, index) => {
      const { valueFieldValue, valueFieldPlaceHolder } = PropertyTable.propertyInput(prop.value)
      return (
        <PropertyRow
          key={'row-' + index}
          propertyKey={prop.key}
          separator={separator}
          keysTitle={keysTitle}
          propertySummary={propertySummary}
          viewModeActive={viewModeActive}
          onMergeOnValues={() => onMergeOnValues(prop.key)}
          onKeyChange={newKey => onPropertyKeyChange(prop.key, newKey, index)}
          onValueChange={newValue => onSavePropertyValue(prop.key, newValue)}
          onDeleteProperty={() => onDeleteProperty(prop.key)}
          valueFieldValue={valueFieldValue}
          valueFieldPlaceHolder={valueFieldPlaceHolder}
          setFocusHandler={action => this.focusHandlers[index] = action}
          onNext={() => onNextProperty(index + 1)}
          keyDisabled={error && invalidIndex !== index}
          valueDisabled={error}
        />
      )
    })
    return (
      <Form.Field key='propertiesTable'>
        <label>{title}</label>
        <Table compact collapsing style={{ marginTop: 0 }}>
          {columns && rows.length > 0 ? (
            <Table.Header>
              <Table.Row>
                {columns.map((column, index) => (
                  // Property names are aligned to the right in their rows
                  <Table.HeaderCell key={column} textAlign={index === 0 ? 'right' : undefined}>{column}</Table.HeaderCell>
                ))}
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
          ) : null}
          <Table.Body>
            {rows}
          </Table.Body>
        </Table>
        {
          error ? <Message negative>{error}</Message> : null
        }
        <Button
          key='addProperty'
          onClick={addEmptyProperty}
          basic
          color='black'
          floated='right'
          size="tiny"
          icon="plus"
          content='Property'
          type='button'
          disabled={error}
        />
      </Form.Field>
    )
  }
}
