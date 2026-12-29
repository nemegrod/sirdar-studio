import { connect } from 'react-redux';
import { setActiveLayer, setLayerShown } from '../actions/rdfLayers';
import { LayerPanel } from '../components/LayerPanel';
import { getPresentGraph } from '../selectors';

const mapStateToProps = (state) => ({
  shown: state.rdfLayers.shown,
  active: state.rdfLayers.active,
  classTables: getPresentGraph(state).rdf?.classTables === true,
});

const mapDispatchToProps = (dispatch) => ({
  onShownChange: (layer, shown) => dispatch(setLayerShown(layer, shown)),
  onActivate: (layer) => dispatch(setActiveLayer(layer)),
});

export default connect(mapStateToProps, mapDispatchToProps)(LayerPanel);
