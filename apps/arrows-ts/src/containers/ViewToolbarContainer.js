import { connect } from 'react-redux';
import {
  keepLayout,
  leaveViewMode,
  setViewDensity,
  unpinAllNodes,
} from '../actions/viewMode';
import { ViewToolbar } from '../components/ViewToolbar';

const mapStateToProps = ({ viewMode }) => ({
  density: viewMode.density,
  moving: viewMode.moving,
  anyPinned: Object.keys(viewMode.pins).length > 0,
});

const mapDispatchToProps = (dispatch) => ({
  onDensityChange: (density) => dispatch(setViewDensity(density)),
  onUnpinAll: () => dispatch(unpinAllNodes()),
  onReset: () => dispatch(leaveViewMode()),
  onKeep: () => dispatch(keepLayout()),
});

export default connect(mapStateToProps, mapDispatchToProps)(ViewToolbar);
