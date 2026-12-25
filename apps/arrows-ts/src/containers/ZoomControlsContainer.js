import { connect } from 'react-redux';
import { fitView, zoomBySteps } from '../actions/zoom';
import { ZoomControls } from '../components/ZoomControls';
import { isAtSmallestScale } from '../selectors/zoom';

const mapStateToProps = (state) => ({
  atSmallestScale: isAtSmallestScale(state),
});

const mapDispatchToProps = (dispatch) => ({
  onZoomIn: () => dispatch(zoomBySteps(1)),
  onZoomOut: () => dispatch(zoomBySteps(-1)),
  onFit: () => dispatch(fitView()),
});

export default connect(mapStateToProps, mapDispatchToProps)(ZoomControls);
