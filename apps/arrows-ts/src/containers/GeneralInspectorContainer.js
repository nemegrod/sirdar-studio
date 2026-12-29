import {connect} from "react-redux";
import {createNode, removePrefix, setBaseIri, setGraphStyle, setGraphStyles, setPrefix} from "../actions/graph";
import GeneralInspector from "../components/GeneralInspector";
import { getPresentGraph, getShownGraph } from "../selectors"
import {styleCustomize, styleTheme} from "../actions/applicationLayout";
import {toggleSelection} from "../actions/selection";

const mapStateToProps = state => {
  return {
    graph: getShownGraph(state),
    diagram: getPresentGraph(state),
    rdfLayers: state.rdfLayers,
    cachedImages: state.cachedImages,
    selection: state.selection,
    viewModeActive: state.viewMode.active,
    styleMode: state.applicationLayout.styleMode
  }
}

const mapDispatchToProps = dispatch => {
  return {
    onSelect: (entities) => {
      dispatch(toggleSelection(entities, 'replace'))
    },
    onSetBaseIri: (baseIri) => {
      dispatch(setBaseIri(baseIri))
    },
    onSetPrefix: (oldPrefix, prefix, namespace) => {
      dispatch(setPrefix(oldPrefix, prefix, namespace))
    },
    onRemovePrefix: (prefix) => {
      dispatch(removePrefix(prefix))
    },
    onSaveGraphStyle: (key, value) => {
      dispatch(setGraphStyle(key, value))
    },
    onPlusNodeClick: () => {
      dispatch(createNode())
    },
    onStyleTheme: () => {
      dispatch(styleTheme())
    },
    onStyleCustomize: () => {
      dispatch(styleCustomize())
    },
    onApplyTheme: (style, classTables) => {
      dispatch(setGraphStyles(style, classTables))
    }
  }
}

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(GeneralInspector)