import React, {Component} from 'react';
import {Button, Modal, Form, TextArea, Message} from "semantic-ui-react";
import TurtleImportResult from "./TurtleImportResult";

class ImportModal extends Component {

  constructor(props) {
    super(props)
    this.state = {
      text: '',
      fileName: null,
      errorMessage: null
    }
  }

  tryImport = () => {
    const result = this.props.importText(this.state.text, this.props.separation, this.state.fileName)
    this.setState({
      errorMessage: result.errorMessage || null
    })
    if (result.refused) {
      this.textArea.focus()
    }
  }

  fileChange = () => {
    const files = this.fileInputRef.files
    if (files.length > 0) {
      const file = files[0]
      // Lets the same file be chosen again
      this.fileInputRef.value = ''
      const refusal = this.props.fileRefusal(file)
      if (refusal) {
        this.setState({errorMessage: refusal})
        this.textArea.focus()
        return
      }
      file.text().then(text => {
        this.setState({text, fileName: file.name, errorMessage: null})
      })
    }
  }

  componentDidUpdate(previousProps) {
    // Back from the question, to the form
    if (previousProps.turtleImport && !this.props.turtleImport && this.textArea) {
      this.textArea.focus()
    }
  }

  onClose = () => {
    // Escape on the question goes back, as its button does
    if (this.props.turtleImport?.question) {
      this.props.onDecline()
    } else {
      this.props.onCancel()
    }
  }

  render() {
    return (
      <Modal
        size="large"
        centered={false}
        open={true}
        onClose={this.onClose}
        data-own-keys
      >
        {this.props.turtleImport ? (
          <TurtleImportResult
            result={this.props.turtleImport}
            onConfirm={this.props.onConfirm}
            onDecline={this.props.onDecline}
            onDone={this.props.onCancel}
          />
        ) : this.renderForm()}
      </Modal>
    )
  }

  renderForm() {
    return (
      <>
        <Modal.Header>Import</Modal.Header>
        <Modal.Content scrolling>
          <Message>
            {this.props.rdf ? (
              <>
                <p>
                  Import arrows JSON with the structure shown in the Export window, or
                  RDF as Turtle (.ttl), N-Triples (.nt), TriG (.trig) or N-Quads (.nq),
                  from a file or as pasted text.
                </p>
                <p>
                  RDF is added to this diagram: nothing is removed or replaced.
                  Graph names are not kept.
                  Other text makes one node for each cell, as from a spreadsheet.
                </p>
                <p>
                  RDF, arrows JSON and other text can also be pasted straight into the app.
                </p>
              </>
            ) : (
              <>
            <p>
              Import using the same JSON structure as you can see in the Export window.
            </p>
            <p>
              Alternatively, if you don't provide a JSON object,
              input will be treated as plain text, delimited by tabs and line breaks.
              For example, copy and paste from a spreadsheet to create one node per cell.
            </p>
            <p>
              Both of these import formats are also available by simply pasting into the app;
              you don't need to use this Import window if you already have the data on your
              clipboard.
            </p>
              </>
            )}
          </Message>
          <Form>
            <Form.Field>
              <Button
                content="Choose File"
                labelPosition="left"
                icon="file"
                onClick={() => this.fileInputRef.click()}
              />
              <input
                ref={(element) => this.fileInputRef = element}
                type="file"
                hidden
                onChange={this.fileChange}
              />
            </Form.Field>
            <TextArea
              ref={(element) => this.textArea = element}
              placeholder='Choose a file, or paste text here...'
              style={{
                height: 300,
                fontFamily: 'monospace'
              }}
              onChange={(event) => this.setState({text: event.target.value, fileName: null})}
              value={this.state.text}
            />
          </Form>
          {this.state.errorMessage ? (
            <Message negative>
              <Message.Header>Unable to import</Message.Header>
              <p>{this.state.errorMessage}</p>
            </Message>
          ) : null}
        </Modal.Content>
        <Modal.Actions>
          <Button
            onClick={this.props.onCancel}
            content="Cancel"
          />
          <Button
            primary
            disabled={this.state.text.length === 0}
            onClick={this.tryImport}
            content="Import"
          />
        </Modal.Actions>
      </>
    )
  }
}

export default ImportModal