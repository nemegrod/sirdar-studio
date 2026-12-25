import {connect} from 'react-redux'
import {showAboutDialog, showHelpDialog} from "../actions/applicationDialogs";
import Footer from "../components/Footer";

const mapStateToProps = () => {
  return {
  }
}

const mapDispatchToProps = dispatch => {
  return {
    onHelpClick: () => {
      dispatch(showHelpDialog())
    },
    onAboutClick: () => {
      dispatch(showAboutDialog())
    }
  }
}

const FooterContainer = connect(
  mapStateToProps,
  mapDispatchToProps
)(Footer)

export default FooterContainer
