import {retrieveHelpDismissed} from "../actions/localStorage";
export default function applicationDialogs(state = {
  showExportDialog: false,
  showSaveAsDialog: false,
  showImportDialog: false,
  showHelpDialog: !retrieveHelpDismissed(),
  showAboutDialog: false,
  showNewDiagramDialog: false,
  turtleImport: null,
  hiddenContent: null,
  pasteRefusedText: null,
  unsavedChanges: null
}, action) {
  switch (action.type) {
    case 'SHOW_EXPORT_DIALOG':
      return {
        ...state,
        showExportDialog: true
      }

    case 'HIDE_EXPORT_DIALOG':
      return {
        ...state,
        showExportDialog: false
      }

    case 'SHOW_SAVE_AS_DIALOG':
      return {
        ...state,
        showSaveAsDialog: true
      }

    case 'HIDE_SAVE_AS_DIALOG':
      return {
        ...state,
        showSaveAsDialog: false
      }

    case 'SHOW_IMPORT_DIALOG':
      return {
        ...state,
        showImportDialog: true,
        turtleImport: null
      }

    case 'HIDE_IMPORT_DIALOG':
      return {
        ...state,
        showImportDialog: false,
        turtleImport: null
      }

    case 'SHOW_TURTLE_IMPORT':
      return {
        ...state,
        showImportDialog: true,
        turtleImport: action.turtleImport
      }

    case 'HIDE_TURTLE_IMPORT':
      return {
        ...state,
        turtleImport: null
      }

    case 'SHOW_HIDDEN_CONTENT':
      return {
        ...state,
        hiddenContent: {nodeId: action.nodeId}
      }

    case 'HIDE_HIDDEN_CONTENT':
      return {
        ...state,
        hiddenContent: null
      }

    // The question and the summary belong to the diagram that was open
    case 'ENTER_VIEW_MODE':
    case 'NEW_LOCAL_STORAGE_DIAGRAM':
    case 'GET_FILE_FROM_LOCAL_STORAGE':
    case 'GETTING_GRAPH_SUCCEEDED': {
      // Hidden content can be read in view mode too
      const hiddenContent = action.type === 'ENTER_VIEW_MODE' ? state.hiddenContent : null
      if (!state.turtleImport && hiddenContent === state.hiddenContent) return state
      return {
        ...state,
        hiddenContent,
        turtleImport: null,
        showImportDialog: !state.turtleImport?.fromCanvas && state.showImportDialog
      }
    }

    case 'SHOW_HELP_DIALOG':
      return {
        ...state,
        showHelpDialog: true
      }

    case 'HIDE_HELP_DIALOG':
      return {
        ...state,
        showHelpDialog: false
      }

    case 'SHOW_ABOUT_DIALOG':
      return {
        ...state,
        showAboutDialog: true
      }

    case 'HIDE_ABOUT_DIALOG':
      return {
        ...state,
        showAboutDialog: false
      }

    case 'SHOW_NEW_DIAGRAM_DIALOG':
      return {
        ...state,
        showNewDiagramDialog: true
      }

    case 'HIDE_NEW_DIAGRAM_DIALOG':
      return {
        ...state,
        showNewDiagramDialog: false
      }

    case 'SHOW_PASTE_REFUSED_DIALOG':
      return {
        ...state,
        pasteRefusedText: action.text
      }

    case 'HIDE_PASTE_REFUSED_DIALOG':
      return {
        ...state,
        pasteRefusedText: null
      }

    case 'SHOW_UNSAVED_CHANGES_DIALOG':
      return {
        ...state,
        unsavedChanges: action.target
      }

    case 'HIDE_UNSAVED_CHANGES_DIALOG':
      return {
        ...state,
        unsavedChanges: null
      }

    default:
      return state
  }

}