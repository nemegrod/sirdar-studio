import React, {Component} from 'react'
import GraphContainer from "../containers/GraphContainer"
import {connect} from 'react-redux'
import withKeybindings, { isTextTarget, ownsKey, startsText } from '../interactions/Keybindings'
import {windowResized} from "../actions/applicationLayout"
import {startTypingOnNode} from "../actions/selection"
import HeaderContainer from '../containers/HeaderContainer'
import CanvasOverlays from "../components/CanvasOverlays"
import InspectorChooser from "../containers/InspectorChooser"
import {computeCanvasSize, inspectorWidth} from "../model/applicationLayout";
import ExportContainer from "../containers/ExportContainer";
import HelpModal from "../components/HelpModal";
import AboutModal from "../components/AboutModal";
import FooterContainer from "../containers/FooterContainer";
import LocalStoragePickerContainer from "../containers/LocalStoragePickerContainer";
import SaveAsContainer from "../containers/SaveAsContainer";
import ImportContainer from "../containers/ImportContainer";
import {pasteOnCanvas} from "../actions/turtleImport";
import {handleCopy} from "../actions/export";
import NewDiagramModal from "../components/NewDiagramModal";
import PasteRefusedModal from "../components/PasteRefusedModal";
import HiddenContentModal from "../components/HiddenContentModal";
import UnsavedChangesModal from "../components/UnsavedChangesModal";
import {getPresentGraph} from "../selectors";
import {isRdf} from "../model/rdf/notation";

import './App.css'

export interface AppProps {
  inspectorVisible:boolean;
  viewModeActive:boolean;
  saveFailed:boolean;
  openFailed:boolean;
  rdfDiagram:boolean;
  rdfLayers:any;
  showSaveAsDialog:boolean;
  showExportDialog:boolean;
  showImportDialog:boolean;
  pickingFromLocalStorage:boolean;
  canvasHeight:number;
  fireAction:any;
  startTypingOnNode: () => boolean;
  handleCopy: (ev:ClipboardEvent) => void;
  handlePaste: (ev:ClipboardEvent) => void;
  onWindowResized: (this: Window, ev: UIEvent) => any
}

class App extends Component<AppProps> {
  constructor (props:AppProps) {
    super(props)
    window.addEventListener('keydown', this.fireKeyboardShortcutAction.bind(this))
    window.addEventListener('copy', this.handleCopy.bind(this))
    window.addEventListener('paste', this.handlePaste.bind(this))
  }

  render() {
    const {
      inspectorVisible,
      viewModeActive,
      showSaveAsDialog,
      showExportDialog,
      showImportDialog,
      pickingFromLocalStorage
    } = this.props

    const saveAsModal = showSaveAsDialog ? (<SaveAsContainer/>) : null
    const exportModal = showExportDialog ? (<ExportContainer/>) : null
    const importModal = showImportDialog ? (<ImportContainer/>) : null
    const localStorageModal = pickingFromLocalStorage ? <LocalStoragePickerContainer/> : null

    const inspector = inspectorVisible ? (
      <aside style={{
        width: inspectorWidth,
        height: this.props.canvasHeight,
        overflowY: 'scroll',
        borderLeft: '1px solid #D4D4D5',
      }}>
          <InspectorChooser/>
      </aside>
    ) : null

    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        margin: 0
      }}>
        {saveAsModal}
        {exportModal}
        {importModal}
        {localStorageModal}
        <HelpModal/>
        <AboutModal/>
        <NewDiagramModal/>
        <PasteRefusedModal/>
        <HiddenContentModal/>
        <UnsavedChangesModal/>
        <HeaderContainer/>
        <section style={{
          flex: 2,
          display: 'flex',
          flexDirection: 'row'
        }}>
          <div style={{position: 'relative'}}>
            <GraphContainer/>
            <CanvasOverlays
              saveFailed={this.props.saveFailed}
              openFailed={this.props.openFailed}
              viewModeActive={viewModeActive}
              rdfDiagram={this.props.rdfDiagram}
              rdfLayers={this.props.rdfLayers}
            />
          </div>
          {inspector}
        </section>
        <FooterContainer/>
      </div>
    );
  }

  fireKeyboardShortcutAction(ev:KeyboardEvent) {
    if (ownsKey(ev) || isTextTarget(ev)) return
    // The browser then puts the character in the text that is opened
    if (startsText(ev) && this.props.startTypingOnNode()) return

    const handled = this.props.fireAction(ev)
    if (handled) {
      ev.preventDefault()
      ev.stopPropagation()
    }
  }

  handleCopy(ev:ClipboardEvent) {
    if (isTextTarget(ev)) return
    console.log('copying')
    this.props.handleCopy(ev)
  }

  handlePaste(ev:ClipboardEvent) {
    if (isTextTarget(ev)) return
    this.props.handlePaste(ev)
  }

  componentDidMount() {
    window.addEventListener('resize', this.props.onWindowResized)
  }
}

const mapStateToProps = (state:any) => ({
  inspectorVisible: state.applicationLayout.inspectorVisible,
  viewModeActive: state.viewMode.active,
  saveFailed: !!state.storage.saveFailed,
  openFailed: !!state.storage.openFailed,
  rdfDiagram: isRdf(getPresentGraph(state)),
  rdfLayers: state.rdfLayers,
  canvasHeight: computeCanvasSize(state.applicationLayout).height,
  pickingFromLocalStorage: state.storage.status === 'PICKING_FROM_LOCAL_STORAGE',
  showSaveAsDialog: state.applicationDialogs.showSaveAsDialog,
  showExportDialog: state.applicationDialogs.showExportDialog,
  showImportDialog: state.applicationDialogs.showImportDialog
})


const mapDispatchToProps = (dispatch:any) => {
  return {
    onWindowResized: () => dispatch(windowResized(window.innerWidth, window.innerHeight)),
    startTypingOnNode: () => dispatch(startTypingOnNode()),
    handleCopy: () => dispatch(handleCopy()),
    handlePaste: (clipboardEvent:any) => dispatch(pasteOnCanvas(clipboardEvent))
  }
}

// NOTE: compose(a,b,c)(X) ==[BECOMES]=> a(b(c(X)))
// export default compose(
//   connect(mapStateToProps, mapDispatchToProps),
//   withKeybindings
// )(App)
export default connect(mapStateToProps, mapDispatchToProps)(withKeybindings(App))
