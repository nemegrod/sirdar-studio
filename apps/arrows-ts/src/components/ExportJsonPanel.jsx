import React, {Component} from 'react';
import {Form, Icon, TextArea} from "semantic-ui-react";
import { Base64 } from 'js-base64';

export const jsonText = graph => JSON.stringify(graph, null, 2)

class ExportJsonPanel extends Component {

  constructor(props) {
    super(props);
  }

  render() {
    const jsonString = jsonText(this.props.graph)
    const dataUrl = "data:application/json;base64," + Base64.encode(jsonString)

    return (
      <Form>
        <Form.Field>
          <a className='ui button' href={dataUrl} download={this.props.diagramName + ".json"}><Icon name="download"/>Download</a>
        </Form.Field>
        <TextArea
          style={{
            height: 500,
            fontFamily: 'monospace'
          }}
          value={jsonString}
        />
      </Form>
    )
  }
}

export default ExportJsonPanel