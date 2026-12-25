import { connect } from 'react-redux';
import { setActiveLayer, setLayerShown } from '../actions/rdfLayers';
import { LayerPanel } from '../components/LayerPanel';

const mapStateToProps = ({ rdfLayers }) => ({
  shown: rdfLayers.shown,
  active: rdfLayers.active,
});

const mapDispatchToProps = (dispatch) => ({
  onShownChange: (layer, shown) => dispatch(setLayerShown(layer, shown)),
  onActivate: (layer) => dispatch(setActiveLayer(layer)),
});

export default connect(mapStateToProps, mapDispatchToProps)(LayerPanel);
