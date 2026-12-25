import {connect} from 'react-redux'
import Header from '../components/Header'
import {toggleInspector} from "../actions/applicationLayout";
import {renameDiagram} from "../actions/diagramName";
import {showAboutDialog, showExportDialog, showHelpDialog, showImportDialog, showNewDiagramDialog, showSaveAsDialog} from "../actions/applicationDialogs";
import {
  openRecentFile,
  pickDiagram
} from "../actions/storage";
import {enterViewMode} from "../actions/viewMode";
import {getPresentGraph, getShownGraph} from "../selectors";
import {isRdf, LPG, RDF} from "../model/rdf/notation";
import {redo, undo} from "../actions/history";
import {getUndoRedoAvailability} from "../selectors/history";

const mapStateToProps = state => {
  const {canUndo, canRedo} = getUndoRedoAvailability(state)
  return {
    recentStorage: state.recentStorage,
    diagramName: state.diagramName,
    notation: isRdf(getPresentGraph(state)) ? RDF : LPG,
    showNewDiagramDialog: state.applicationDialogs.showNewDiagramDialog,
    showUnsavedChangesDialog: state.applicationDialogs.unsavedChanges !== null,
    canUndo,
    canRedo,
    anyNodeShown: getShownGraph(state).nodes.length > 0,
    viewModeActive: state.viewMode.active,
    storage: state.storage
  }
}

const mapDispatchToProps = dispatch => {
  return {
    onNewDiagram: () => {
      dispatch(showNewDiagramDialog())
    },
    pickFileToOpen: () => {
      dispatch(pickDiagram('LOCAL_STORAGE'))
    },
    openRecentFile: (entry) => {
      dispatch(openRecentFile(entry))
    },
    setDiagramName: (diagramName) => {
      dispatch(renameDiagram(diagramName))
    },
    undo: () => dispatch(undo()),
    redo: () => dispatch(redo()),
    onViewClick: () => dispatch(enterViewMode()),
    showInspector: () => {
      dispatch(toggleInspector())
    },
    onExportClick: () => {
      dispatch(showExportDialog())
    },
    onSaveAsClick: () => {
      dispatch(showSaveAsDialog())
    },
    onImportClick: () => {
      dispatch(showImportDialog())
    },
    onHelpClick: () => {
      dispatch(showHelpDialog())
    },
    onAboutClick: () => {
      dispatch(showAboutDialog())
    }
  }
}

const HeaderContainer = connect(
  mapStateToProps,
  mapDispatchToProps
)(Header)

export default HeaderContainer
