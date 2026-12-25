import {connect} from "react-redux"
import ImportModal from "../components/ImportModal";
import {hideImportDialog} from "../actions/applicationDialogs";
import {nodeSeparation} from "../actions/import";
import {confirmTurtleImport, declineTurtleImport, fileRefusal, importText} from "../actions/turtleImport";
import {isRdf} from "../model/rdf/notation";
import {getPresentGraph} from "../selectors";

const mapStateToProps = (state) => {
  return {
    separation: nodeSeparation(state),
    rdf: isRdf(getPresentGraph(state)),
    turtleImport: state.applicationDialogs.turtleImport
  }
}

const mapDispatchToProps = (dispatch) => {
  return {
    importText: (text, separation, fileName) => dispatch(importText(text, separation, fileName)),
    fileRefusal: (file) => dispatch(fileRefusal(file)),
    onConfirm: () => dispatch(confirmTurtleImport()),
    onDecline: () => dispatch(declineTurtleImport()),
    onCancel: () => {
      dispatch(hideImportDialog())
    }
  }
}

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(ImportModal)
