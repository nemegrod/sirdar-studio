export const showExportDialog = () => {
  return {
    type: 'SHOW_EXPORT_DIALOG'
  }
}

export const hideExportDialog = () => {
  return {
    type: 'HIDE_EXPORT_DIALOG'
  }
}

export const showSaveAsDialog = () => {
  return {
    type: 'SHOW_SAVE_AS_DIALOG'
  }
}

export const hideSaveAsDialog = () => {
  return {
    type: 'HIDE_SAVE_AS_DIALOG'
  }
}

export const showImportDialog = () => {
  return {
    type: 'SHOW_IMPORT_DIALOG'
  }
}

export const hideImportDialog = () => {
  return {
    type: 'HIDE_IMPORT_DIALOG'
  }
}

// The question or the summary of a Turtle import, shown in the import dialog
export const showTurtleImport = (turtleImport) => {
  return {
    type: 'SHOW_TURTLE_IMPORT',
    turtleImport
  }
}

export const hideTurtleImport = () => {
  return {
    type: 'HIDE_TURTLE_IMPORT'
  }
}

// The hidden content of a node, or of the diagram for null
export const showHiddenContent = (nodeId) => {
  return {
    type: 'SHOW_HIDDEN_CONTENT',
    nodeId
  }
}

export const hideHiddenContent = () => {
  return {
    type: 'HIDE_HIDDEN_CONTENT'
  }
}

export const showHelpDialog = () => {
  return {
    type: 'SHOW_HELP_DIALOG'
  }
}

export const hideHelpDialog = () => {
  return {
    type: 'HIDE_HELP_DIALOG'
  }
}

export const showAboutDialog = () => {
  return {
    type: 'SHOW_ABOUT_DIALOG'
  }
}

export const hideAboutDialog = () => {
  return {
    type: 'HIDE_ABOUT_DIALOG'
  }
}

export const showNewDiagramDialog = () => {
  return {
    type: 'SHOW_NEW_DIAGRAM_DIALOG'
  }
}

export const hideNewDiagramDialog = () => {
  return {
    type: 'HIDE_NEW_DIAGRAM_DIALOG'
  }
}

export const showPasteRefusedDialog = (text) => {
  return {
    type: 'SHOW_PASTE_REFUSED_DIALOG',
    text
  }
}

export const hidePasteRefusedDialog = () => {
  return {
    type: 'HIDE_PASTE_REFUSED_DIALOG'
  }
}

export const showUnsavedChangesDialog = (target) => {
  return {
    type: 'SHOW_UNSAVED_CHANGES_DIALOG',
    target
  }
}

export const hideUnsavedChangesDialog = () => {
  return {
    type: 'HIDE_UNSAVED_CHANGES_DIALOG'
  }
}
