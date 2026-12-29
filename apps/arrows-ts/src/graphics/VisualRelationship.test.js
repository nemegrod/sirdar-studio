import { emptyGraph } from '../model/Graph';
import { NodeShape } from '../model/NodeShape';
import { LPG, RDF } from '../model/rdf/notation';
import { constructGraphFromFile } from '../storage/constructGraphFromFile';
import { relationshipArrowDimensions } from './arrowDimensions';
import { VisualRelationship } from './VisualRelationship';

const textContext = { measureText: (text) => ({ width: text.length * 8 }) };

const shownText = (graph) => {
  const [relationship] = graph.relationships;
  const end = (id) => ({
    node: graph.nodes.find((n) => n.id === id),
    shape: NodeShape.circle(50),
  });
  const resolved = {
    ...relationship,
    relationship,
    from: end(relationship.fromId),
    to: end(relationship.toId),
  };
  // The dimensions that the app gives the arrow, which mark a type arrow
  const arrow = {
    dimensions: relationshipArrowDimensions(resolved, graph, resolved.from),
    shaftAngle: () => 0,
  };
  return new VisualRelationship(resolved, graph, arrow, false, textContext, {})
    .type?.text;
};

const node = (id, layer) => ({
  id,
  caption: id,
  position: { x: 0, y: 0 },
  labels: [],
  properties: {},
  style: {},
  layer,
});

const typed = (notation, type) => ({
  ...emptyGraph(notation),
  nodes: [node('n0', 'ontology'), node('n1', 'assets')],
  relationships: [
    { id: 'r0', fromId: 'n1', toId: 'n0', type, properties: {}, style: {} },
  ],
});

it('shows rdf:type on a type arrow of a new diagram', () => {
  expect(shownText(typed(RDF, 'rdf:type'))).toEqual('rdf:type');
});

it('shows rdf:type on a type arrow of an earlier diagram', () => {
  const file = typed(RDF, '');
  delete file.rdf.followsClassStyle;
  const { graph } = constructGraphFromFile(JSON.parse(JSON.stringify(file)));
  expect(shownText(graph)).toEqual('rdf:type');
});

it('shows the own type of an LPG relationship', () => {
  expect(shownText(typed(LPG, 'KNOWS'))).toEqual('KNOWS');
  expect(shownText(typed(LPG, ''))).toBeUndefined();
});
