import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { RDF } from '../model/rdf/notation';
import VisualGraph from './VisualGraph';
import VisualNode from './VisualNode';

const textContext = { measureText: (text) => ({ width: text.length * 8 }) };

const visualGraph = (classTables) => {
  const empty = emptyGraph(RDF);
  const node = {
    id: 'n0',
    caption: '',
    labels: [],
    layer: 'ontology',
    position: new Point(100, 100),
    properties: {},
    style: {},
  };
  const graph = {
    ...empty,
    style: { ...empty.style, radius: 80, 'border-width': 2 },
    rdf: { ...empty.rdf, ...(classTables && { classTables: true }) },
    nodes: [node],
  };
  const visualNode = new VisualNode(node, graph, false, false, textContext, {});
  return new VisualGraph(graph, { n0: visualNode }, []);
};
const typeAt = (graph, dx, dy) =>
  graph.entityAtPoint(new Point(100 + dx, 100 + dy))?.entityType;

it('follows the rectangle of a table', () => {
  const graph = visualGraph(true);
  expect(typeAt(graph, 77, -77)).toEqual('node');
  expect(typeAt(graph, 85, 0)).toEqual('nodeRing');
  expect(typeAt(graph, 85, 70)).toEqual('nodeRing');
  expect(typeAt(graph, 94, 0)).toBeUndefined();
  expect(graph.boundingBox()).toMatchObject({ left: 18, right: 182 });
});

it('follows the circle of any other node', () => {
  const graph = visualGraph(false);
  expect(typeAt(graph, 77, -77)).toBeUndefined();
  expect(typeAt(graph, 81, 0)).toEqual('node');
  expect(typeAt(graph, 85, 0)).toEqual('nodeRing');
});
