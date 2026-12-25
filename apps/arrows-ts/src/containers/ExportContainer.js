import {connect} from "react-redux"
import ExportModal from "../components/ExportModal";
import {hideExportDialog} from "../actions/applicationDialogs";
import { LPG, RDF, isRdf } from "../model/rdf/notation"
import { getGraph, getPresentGraph } from "../selectors"

const mapStateToProps = state => {
  const graph = getPresentGraph(state)
  return {
    graph,
    notation: isRdf(graph) ? RDF : LPG,
    shownLayers: state.rdfLayers.shown,
    viewModeActive: state.viewMode.active,
    cachedImages: state.cachedImages,
    diagramName: state.diagramName
  }
}

const mapDispatchToProps = dispatch => {
  return {
    // Called once by the dialog. As a value it would change with every step of the view layout.
    getPictureGraph: () => dispatch((_, getState) => getGraph(getState())),
    onCancel: () =>{
      dispatch(hideExportDialog())
    }
  }
}

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(ExportModal)