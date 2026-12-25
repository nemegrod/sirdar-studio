import { arrowLayer, showLayers, withValidTypeArrows } from './layers';

const arrow = (id, fromId, toId, type = '') => ({ id, fromId, toId, type });
const graph = (relationships) => ({
  notation: 'RDF',
  rdf: { baseIri: 'http://example.org/', prefixes: [] },
  nodes: [
    { id: 'c1', caption: 'Dog', layer: 'ontology', labels: [], properties: {} },
    { id: 'c2', caption: ' ', layer: 'ontology', labels: [], properties: {} },
    { id: 'i1', caption: 'Rex', layer: 'assets', labels: [], properties: {} },
    { id: 'i2', caption: 'Eva', layer: 'assets', labels: [], properties: {} },
  ],
  relationships,
});

const valid = graph([
  arrow('r1', 'i1', 'c1', 'rdf:type'),
  arrow('r2', 'c1', 'c2', 'rdfs:subClassOf'),
  arrow('r3', 'i1', 'c2', 'rdf:type'),
  arrow('r4', 'i2', 'i1', 'owns'),
]);

it('makes an arrow between the layers a type, from either direction and once', () => {
  const result = withValidTypeArrows(
    graph([
      arrow('r1', 'c1', 'i1'),
      arrow('r2', 'i1', 'c1', 'likes'),
      arrow('r3', 'i2', 'c1', 'likes'),
      arrow('r4', 'i1', 'i2', 'likes'),
    ])
  );
  expect(result.relationships).toEqual([
    arrow('r1', 'i1', 'c1', 'rdf:type'),
    arrow('r3', 'i2', 'c1', 'rdf:type'),
    arrow('r4', 'i1', 'i2', 'likes'),
  ]);
});

it('returns the same graph when every type is valid', () => {
  expect(withValidTypeArrows(valid)).toBe(valid);
});

it('returns the same graph when both layers are shown', () => {
  expect(showLayers(valid, { ontology: true, assets: true })).toBe(valid);
});

it('shows only Ontology', () => {
  const { nodes, relationships } = showLayers(valid, {
    ontology: true,
    assets: false,
  });
  expect(nodes).toEqual(valid.nodes.slice(0, 2));
  expect(relationships.map(({ id }) => id)).toEqual(['r2']);
});

it('shows only Assets, with types as labels', () => {
  const { nodes, relationships } = showLayers(valid, {
    ontology: false,
    assets: true,
  });
  expect(nodes.map(({ id, labels }) => [id, labels])).toEqual([
    ['i1', ['Dog', '(unnamed class)']],
    ['i2', []],
  ]);
  expect(relationships.map(({ id }) => id)).toEqual(['r4']);
  expect(valid.nodes[2].labels).toEqual([]);
});

it('gives the layer of an arrow', () => {
  const [c1, c2, i1] = valid.nodes;
  expect(arrowLayer(c1, c2)).toEqual('ontology');
  expect(arrowLayer(i1, c1)).toEqual('assets');
});
