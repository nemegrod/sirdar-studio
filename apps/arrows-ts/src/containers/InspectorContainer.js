import {connect} from "react-redux";
import {
  setProperty,
  setNodeCaption,
  setRelationshipType,
  renameProperty,
  removeProperty,
  setArrowsProperty,
  removeArrowsProperty,
  reverseRelationships,
  addLabel,
  renameLabel,
  removeLabel,
  duplicateSelection,
  convertCaptionsToLabels,
  convertCaptionsToPropertyValues,
  inlineRelationships,
  mergeOnPropertyValues,
  mergeNodes,
  deleteSelection,
  addTypes,
  removeTypes,
  setObjectProperty,
  setNodeIri,
  setLabelLanguage,
  removeFirstLabel,
  addSuperclass
} from "../actions/graph";
import DetailInspector from "../components/DetailInspector"
import { getSelectedNodes } from "../selectors/inspection";
import { getPresentGraph, getShownGraph } from "../selectors"
import {toggleSelection} from "../actions/selection";

const mapStateToProps = state => {
  // Never getGraph, so that temporary positions do not redraw the panel
  const graph = getShownGraph(state)
  return {
    graph,
    diagram: getPresentGraph(state),
    rdfLayers: state.rdfLayers,
    cachedImages: state.cachedImages,
    selection: state.selection,
    viewModeActive: state.viewMode.active,
    selectedNodes: getSelectedNodes({ ...state, graph }),
    inspectorVisible: state.applicationLayout.inspectorVisible
  }
}

const mapDispatchToProps = dispatch => {
  return {
    onAddLabel: (selection, label) => {
      dispatch(addLabel(selection, label))
    },
    onRenameLabel: (selection, oldLabel, newLabel) => {
      dispatch(renameLabel(selection, oldLabel, newLabel))
    },
    onRemoveLabel: (selection, label) => {
      dispatch(removeLabel(selection, label))
    },
    onSaveCaption: (selection, caption, language) => {
      dispatch(setNodeCaption(selection, caption, language))
    },
    onConvertCaptionsToLabels: () => {
      dispatch(convertCaptionsToLabels())
    },
    onConvertCaptionsToPropertyValues: () => {
      dispatch(convertCaptionsToPropertyValues())
    },
    onSaveType: (selection, type) => {
      dispatch(setRelationshipType(selection, type))
    },
    onMergeOnValues: (selection, propertyKey) => {
      dispatch(mergeOnPropertyValues(selection, propertyKey))
    },
    onSavePropertyKey: (selection, oldPropertyKey, newPropertyKey) => {
      dispatch(renameProperty(selection, oldPropertyKey, newPropertyKey))
    },
    onSavePropertyValue: (selection, key, value) => {
      dispatch(setProperty(selection, key, value))
    },
    onSaveArrowsPropertyValue: (selection, key, value) => {
      dispatch(setArrowsProperty(selection, key, value))
    },
    onDeleteProperty: (selection, key) => {
      dispatch(removeProperty(selection, key))
    },
    onDeleteArrowsProperty: (selection, key) => {
      dispatch(removeArrowsProperty(selection, key))
    },
    onDuplicate: () => {
      dispatch(duplicateSelection())
    },
    onDelete: () => {
      dispatch(deleteSelection())
    },
    reverseRelationships: selection => {
      dispatch(reverseRelationships(selection))
    },
    mergeNodes: selection => {
      dispatch(mergeNodes(selection))
    },
    inlineRelationships: selection => {
      dispatch(inlineRelationships(selection))
    },
    onAddTypes: (individualIds, classIds) => {
      dispatch(addTypes(individualIds, classIds))
    },
    onRemoveTypes: relationshipIdMap => {
      dispatch(removeTypes(relationshipIdMap))
    },
    onSetObjectProperty: (name, settings) => {
      dispatch(setObjectProperty(name, settings))
    },
    onSetIri: (nodeId, iri) => {
      dispatch(setNodeIri(nodeId, iri))
    },
    onSetLanguage: (nodeId, language) => {
      dispatch(setLabelLanguage(nodeId, language))
    },
    onRemoveFirstLabel: (nodeId) => {
      dispatch(removeFirstLabel(nodeId))
    },
    onAddSuperclass: (classId, superclassId) => {
      dispatch(addSuperclass(classId, superclassId))
    },
    onSelect: (entities) => {
      dispatch(toggleSelection(entities, 'replace'))
    }
  }
}

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(DetailInspector)