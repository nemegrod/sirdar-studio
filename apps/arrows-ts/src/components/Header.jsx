import React, {PureComponent} from 'react'
import { Icon, Label, Menu, Button, ButtonGroup } from 'semantic-ui-react'
import { DiagramNameEditor } from "./DiagramNameEditor"
import { editOnlyTitle } from "./EditOnlyButton"

const storageNames = {
  LOCAL_STORAGE: 'Web Browser storage'
}

const storageStatusMessage = (props) => {
  const storageName = storageNames[props.storage.mode]
  if (storageName) {
    const statusMessages = {
      READY: `Saved to ${storageName}`,
      GET: `Loading from ${storageName}`,
      GETTING: `Loading from ${storageName}`,
      PUTTING: `Saving to ${storageName}...`
    }
    return (
      <span>{props.storage.saveFailed ? 'Not saved' : statusMessages[props.storage.status] || ''}</span>
    )
  } else {
    return null
  }
}

const storageIcon = (storageMode) => {
  switch (storageMode) {
    case 'LOCAL_STORAGE':
      return 'window maximize outline'

    default:
      return 'square outline'
  }
}

const viewButtonTitle = ({ viewModeActive, anyNodeShown }) => {
  if (viewModeActive) return 'You are in view mode'
  return anyNodeShown ? 'View with a live layout' : 'Add or show a node to use view mode'
}

class Header extends PureComponent {
  constructor(props) {
    super(props)
  }

  componentDidUpdate(prevProps) {
    // The "New diagram" dialog was opened from the logo menu
    // The question about unsaved changes, which can follow it, takes the focus itself
    if (prevProps.showNewDiagramDialog && !this.props.showNewDiagramDialog && !this.props.showUnsavedChangesDialog) {
      this.logoMenu.focus()
    }
    // The view toolbar had the focus and is gone. After the question about unsaved changes, the focus belongs to the canvas.
    if (prevProps.viewModeActive && !this.props.viewModeActive && !prevProps.showUnsavedChangesDialog && document.activeElement === document.body) {
      this.viewButton.focus()
    }
  }

  // shouldComponentUpdate(nextProps, nextState, nextContext) {
  //   console.log(this.props.storage, nextProps.storage,
  //     this.props.storage !== nextProps.storage
  //   )
  //   return (
  //     this.props.recentStorage !== nextProps.recentStorage ||
  //     this.props.diagramName !== nextProps.diagramName ||
  //     this.props.storage !== nextProps.storage
  //   )
  // }

  render() {
    const recentlyAccessFiles = this.props.recentStorage.slice(1,11).map((entry, i) => (
      <div key={'recentlyAccessFiles' + i} role="option" className="item" onClick={() => this.props.openRecentFile(entry)}
           style={{
             maxWidth: '20em',
             overflow: 'hidden',
             whiteSpace: 'nowrap',
             textOverflow: 'ellipsis'
           }}>
        <i aria-hidden="true" className={'icon ' + storageIcon(entry.mode)}/>
        <span className="text">{entry.diagramName}</span>
      </div>
    ))

    const viewDisabled = this.props.viewModeActive || !this.props.anyNodeShown

    return (
      <Menu attached='top' style={{borderRadius: 0}} borderless>
        <div role="listbox" aria-expanded="true" className="ui item simple dropdown" tabIndex="0"
             ref={elm => this.logoMenu = elm}>
          <i className="icon" style={{height: '1.5em'}}>
            <img src={`${import.meta.env.BASE_URL}sirdar_logo.svg`} style={{height: '1.5em'}} alt='Sirdar Studio logo'/>
          </i>
          <div className="menu transition visible">
            <div role="option" className="item" onClick={() => this.props.onNewDiagram()}>New…</div>
            <div role="option" className="item">
              <i aria-hidden="true" className="dropdown icon"/>
              <span className="text">Open</span>
              <div className="menu transition">
                <div className="header">Recently accessed</div>
                {recentlyAccessFiles}
                <div className="divider"/>
                <div role="option" className="item" onClick={() => this.props.pickFileToOpen()}>Browse…</div>
              </div>
            </div>
            <div role="option" className="item" onClick={this.props.onSaveAsClick}>Save As…</div>
            <div className="divider"/>
            {this.props.viewModeActive ? (
              <div role="option" aria-disabled="true" className="disabled item" title={editOnlyTitle}
                   style={{pointerEvents: 'auto'}}>Import</div>
            ) : (
              <div role="option" className="item" onClick={this.props.onImportClick}>Import</div>
            )}
            <div className="divider"/>
            <div role="option" className="item" onClick={this.props.onHelpClick}>Help</div>
            <div role="option" className="item" onClick={this.props.onAboutClick}>About</div>
          </div>
        </div>
        <DiagramNameEditor
          diagramName={this.props.diagramName}
          setDiagramName={this.props.setDiagramName}
        />
        <Menu.Item>
          <Label basic size='small' title='Notation of this diagram. It cannot be changed.'>
            {this.props.notation}
          </Label>
        </Menu.Item>
        <Menu.Item>
          <ButtonGroup>
            <Button
              icon='undo'
              disabled={!this.props.canUndo}
              onClick={this.props.undo}
            />
            <Button
              icon='redo'
              disabled={!this.props.canRedo}
              onClick={this.props.redo}
            />
          </ButtonGroup>
        </Menu.Item>
        <Menu.Item>
          <span data-own-keys title={viewButtonTitle(this.props)}>
            {/* Not the Semantic component, which drops aria-pressed unless it is styled as a toggle */}
            <button
              ref={elm => this.viewButton = elm}
              type='button'
              className={`ui black basic ${viewDisabled ? 'disabled ' : ''}button`}
              aria-pressed={this.props.viewModeActive}
              disabled={viewDisabled}
              onClick={this.props.onViewClick}
            >
              <Icon name='share alternate'/>
              View
            </button>
          </span>
        </Menu.Item>
        <Menu.Item style={{opacity: 0.6}}>
          <Icon name={storageIcon(this.props.storage.mode)}/>
          {storageStatusMessage(this.props)}
        </Menu.Item>
        <Menu.Menu position={'right'}>
          <Menu.Item>
            <Button
              onClick={this.props.onExportClick}
              icon='download'
              basic
              color='black'
              content='Download / Export'
            />
          </Menu.Item>
          <Menu.Item
            title="Open/Close Inspector"
            onClick={this.props.showInspector}>
            <Icon name='sidebar'/>
          </Menu.Item>
        </Menu.Menu>
      </Menu>
    )
  }
}

export default Header
