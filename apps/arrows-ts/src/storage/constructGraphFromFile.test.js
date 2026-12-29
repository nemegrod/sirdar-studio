import { Parser } from 'n3';
import { constructGraphFromFile } from './constructGraphFromFile';
import { emptyGraph } from '../model/Graph';
import { completeWithDefaults } from '../model/styling';
import { labelOf, withCanvasTexts } from '../model/rdf/nodeNames';
import { ImportRefusal } from '../model/rdf/notation';
import { turtleForDiagram } from '../model/rdf/turtle';

const storedGraph = () => ({
  nodes: [
    {
      id: 'n0',
      position: { x: -120.5, y: 40 },
      caption: 'Tea house',
      labels: ['Place', 'Shelter'],
      properties: { altitude: '3440', name: 'Blue door' },
      style: { 'node-color': '#aabbcc', radius: 60 },
    },
    {
      id: 'n1',
      position: { x: 200, y: 0 },
      caption: '',
      labels: [],
      properties: {},
      style: {},
    },
  ],
  relationships: [
    {
      id: 'r0',
      fromId: 'n0',
      toId: 'n1',
      type: 'PATH_TO',
      properties: { hours: '4' },
      style: { 'arrow-width': 7 },
    },
  ],
  style: completeWithDefaults({
    'font-family': 'Nunito',
    'background-color': '#fafafa',
  }),
});

const roundTrip = (data) =>
  JSON.parse(JSON.stringify(constructGraphFromFile(data).graph));

it('reads a wrapped diagram and writes the same content', () => {
  expect(roundTrip({ graph: storedGraph(), diagramName: 'Trek' })).toEqual(
    storedGraph()
  );
});

it('reads a bare graph and writes the same content', () => {
  expect(roundTrip(storedGraph())).toEqual(storedGraph());
});

it('writes exactly the same JSON text for nodes and relationships', () => {
  const { nodes, relationships } = constructGraphFromFile(storedGraph()).graph;
  expect(JSON.stringify(nodes)).toEqual(JSON.stringify(storedGraph().nodes));
  expect(JSON.stringify(relationships)).toEqual(
    JSON.stringify(storedGraph().relationships)
  );
});

it('gives an empty graph for null', () => {
  expect(constructGraphFromFile(null)).toEqual({
    graph: emptyGraph(),
    gangs: [],
  });
});

it('fills in missing optional fields', () => {
  const { graph } = constructGraphFromFile({
    nodes: [
      { id: 'n0', position: { x: 1, y: 2 }, caption: 'A' },
      { id: 'n1', position: { x: 3, y: 4 }, caption: 'B' },
    ],
    relationships: [{ id: 'r0', fromId: 'n0', toId: 'n1' }],
    style: {},
  });
  expect(graph.nodes[0]).toMatchObject({
    labels: [],
    properties: {},
    style: {},
  });
  expect(graph.relationships[0]).toEqual({
    id: 'r0',
    fromId: 'n0',
    toId: 'n1',
    type: '',
    properties: {},
    style: {},
  });
  expect(graph.style).toEqual(completeWithDefaults({}));
});

it('leaves out a relationship whose end node is missing', () => {
  const data = storedGraph();
  data.relationships.push(
    { id: 'r1', fromId: 'n0', toId: 'n9' },
    { id: 'r2', fromId: 'n9', toId: 'n0' }
  );
  expect(
    constructGraphFromFile(data).graph.relationships.map((r) => r.id)
  ).toEqual(['r0']);
});

it('throws if there are no nodes or relationships', () => {
  expect(() => constructGraphFromFile({ nodes: [] })).toThrow();
  expect(() => constructGraphFromFile({ relationships: [] })).toThrow();
});

it('opens a diagram with the notation LPG without the field', () => {
  const data = { ...storedGraph(), notation: 'LPG', rdf: {} };
  data.nodes[0].layer = 'ontology';
  expect(roundTrip(data)).toEqual(storedGraph());
});

const rdfGraph = () => ({
  notation: 'RDF',
  rdf: {
    baseIri: 'http://example.org/zoo#',
    prefixes: [{ prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' }],
    objectProperties: [
      {
        name: 'eats',
        functional: true,
        transitive: false,
        symmetric: false,
        subPropertyOf: 'foaf:knows',
        inverseOf: '',
      },
    ],
    followsClassStyle: true,
    nodeLabels: true,
  },
  nodes: [
    {
      id: 'n0',
      position: { x: 0, y: 0 },
      caption: 'Dog',
      labels: [],
      properties: { name: 'xsd:string' },
      style: {},
      layer: 'ontology',
    },
    {
      id: 'n1',
      position: { x: 200, y: 0 },
      caption: 'Rex',
      labels: [],
      properties: {},
      style: {},
      layer: 'assets',
    },
  ],
  relationships: [
    {
      id: 'n0',
      fromId: 'n1',
      toId: 'n0',
      type: 'rdf:type',
      properties: {},
      style: {},
    },
  ],
  style: completeWithDefaults({}),
});

it('reads an RDF diagram and writes the same content', () => {
  expect(roundTrip(rdfGraph())).toEqual(rdfGraph());
});

it('corrects labels, arrow properties and types, and fills in missing parts', () => {
  const data = rdfGraph();
  delete data.rdf;
  data.nodes[0].labels = ['X'];
  Object.assign(data.relationships[0], {
    fromId: 'n0',
    toId: 'n1',
    type: 'likes',
    properties: { a: 'b' },
  });
  expect(roundTrip(data)).toEqual({
    ...rdfGraph(),
    // Without the marker, the captions are names from an earlier version
    nodes: rdfGraph().nodes.map((node) => ({ ...node, nameOnly: true })),
    rdf: {
      baseIri: 'http://example.org/',
      prefixes: [],
      objectProperties: [],
      followsClassStyle: true,
      nodeLabels: true,
    },
  });
});

it('ignores a built-in prefix with its own namespace', () => {
  const data = rdfGraph();
  data.rdf.prefixes.push({
    prefix: 'owl',
    namespace: 'http://www.w3.org/2002/07/owl#',
  });
  expect(roundTrip(data)).toEqual(rdfGraph());
});

const foaf = rdfGraph().rdf.prefixes[0];
it.each([
  ['unknown-notation', (data) => (data.notation = 'UML')],
  ['no-layer', (data) => delete data.nodes[1].layer],
  ['no-layer', (data) => (data.nodes[1].layer = 'other')],
  ['bad-base', (data) => (data.rdf.baseIri = 'example')],
  ['bad-prefix', (data) => (data.rdf.prefixes[0].prefix = '1a')],
  ['bad-prefix', (data) => (data.rdf.prefixes[0].namespace = 'http://a.org')],
  ['bad-prefix', (data) => data.rdf.prefixes.push(foaf)],
  ['bad-prefix', (data) => (data.rdf.prefixes[0].prefix = 'owl')],
])('refuses invalid content: %s', (refusalCase, change) => {
  const data = rdfGraph();
  change(data);
  let error;
  try {
    constructGraphFromFile(data);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(ImportRefusal);
  expect(error.case).toEqual(refusalCase);
});

it.each([
  ['null', null],
  ['an object', { foaf: 'http://xmlns.com/foaf/0.1/' }],
  ['a text', 'foaf'],
])('reads rdf lists that are %s as empty', (name, value) => {
  const data = rdfGraph();
  data.rdf.prefixes = value;
  data.rdf.objectProperties = value;
  expect(constructGraphFromFile(data).graph.rdf).toEqual({
    baseIri: data.rdf.baseIri,
    prefixes: [],
    objectProperties: [],
    followsClassStyle: true,
    nodeLabels: true,
  });
});

it('leaves out a setting without a text name, and reads a reference that is not text as empty', () => {
  const data = rdfGraph();
  data.rdf.objectProperties = [
    null,
    { name: 5 },
    { name: 'eats', subPropertyOf: 5, inverseOf: {} },
  ];
  expect(constructGraphFromFile(data).graph.rdf.objectProperties).toEqual([
    {
      name: 'eats',
      functional: false,
      transitive: false,
      symmetric: false,
      subPropertyOf: '',
      inverseOf: '',
    },
  ]);
});

const withContent = () => {
  const data = rdfGraph();
  data.rdf.hidden = [
    [{ node: 'n0' }, { name: 'rdfs:subClassOf' }, { blank: 'b1' }],
    [{ blank: 'b1' }, { name: 'rdfs:comment' }, { text: 'x', language: 'en' }],
    [
      { name: 'foaf:Agent' },
      { iri: 'http://example.org/p' },
      { text: '7', datatype: { name: 'xsd:integer' } },
    ],
  ];
  data.rdf.domainRange = [
    {
      property: 'eats',
      side: 'domain',
      statements: [[{ node: 'n0' }], [{ name: 'Cat' }, { node: 'n1' }]],
    },
    // Named although no arrow shows it at the moment
    {
      property: 'gone',
      side: 'range',
      statements: [[{ iri: 'http://other.example/Food' }]],
    },
  ];
  data.relationships[0].unfollowed = ['node-color'];
  return data;
};

it('keeps hidden content, separate statements, unfollowed and the marker', () => {
  expect(roundTrip(withContent())).toEqual(withContent());
  expect(roundTrip({ graph: withContent(), diagramName: 'Zoo' })).toEqual(
    withContent()
  );
});

it('leaves out faulty entries of hidden content and separate statements', () => {
  const data = withContent();
  const [a, p] = [{ node: 'n0' }, { name: 'p' }];
  data.rdf.hidden.push(
    null,
    'text',
    [],
    [a, p],
    [{ node: 'n9' }, p, a],
    [{ text: 'x' }, p, a],
    [a, { blank: 'b1' }, a],
    [a, p, null],
    [a, p, { text: 'x', language: 'a b' }],
    [a, p, { text: 'x', datatype: { blank: 'b1' } }],
    [a, p, { iri: 'relative' }],
    [{ blank: 'b 1' }, p, a]
  );
  data.rdf.domainRange[0].statements.push(
    null,
    [],
    [{ node: 'n9' }],
    [{ blank: 'b1' }]
  );
  data.rdf.domainRange.push(
    null,
    { side: 'domain', statements: [[a]] },
    { property: 'p', side: 'other', statements: [[a]] },
    { property: 'p', side: 'range', statements: 'text' },
    { property: 'p', side: 'range', statements: [[{ node: 'n9' }]] }
  );
  expect(roundTrip(data)).toEqual(withContent());
});

it.each([
  ['null', null],
  ['an object', { a: 1 }],
  ['a text', 'x'],
  ['empty', []],
])('reads hidden content and separate statements that are %s', (_, value) => {
  const data = rdfGraph();
  data.rdf.hidden = value;
  data.rdf.domainRange = value;
  expect(roundTrip(data)).toEqual(rdfGraph());
});

it('gives an LPG diagram none of the RDF fields', () => {
  const data = storedGraph();
  data.rdf = withContent().rdf;
  data.relationships[0].unfollowed = ['node-color'];
  expect(JSON.stringify(constructGraphFromFile(data).graph)).toEqual(
    JSON.stringify(constructGraphFromFile(storedGraph()).graph)
  );
});

describe('names and labels of nodes', () => {
  const both = { ontology: true, assets: true };
  const EX = 'http://example.org/';
  const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
  const triples = (graph) =>
    new Parser()
      .parse(turtleForDiagram(graph, both).text)
      .map(({ subject, predicate, object }) =>
        [
          subject.value.replace(EX, ''),
          predicate.value.replace(/.*#/, ''),
          object.value.replace(/.*#/, '').replace(EX, ''),
          object.language || object.datatype?.value.replace(/.*#/, ''),
        ]
          .filter((part) => part !== undefined)
          .join(' | ')
      )
      .sort();

  // As the version before this one saved it
  const olderGraph = () => {
    const node = (id, layer, caption, properties = {}) => ({
      id,
      position: { x: 0, y: 0 },
      caption,
      labels: [],
      properties,
      style: {},
      layer,
    });
    const graph = {
      ...rdfGraph(),
      nodes: [
        node('n0', 'ontology', 'Person', { name: 'xsd:string' }),
        node('n1', 'ontology', 'Stor hund', {
          'rdfs:label': '"Big dog"@en',
          'rdfs:comment': 'Barks',
          'rdfs:label ': 'Hound',
        }),
        node('n2', 'ontology', 'foaf:Agent', { 'rdfs:label': '' }),
        node('n3', 'assets', 'Alice Smith', { name: 'Alice' }),
        node('n4', 'assets', 'Bob B', { 'rdfs:label': '"5"^^xsd:integer' }),
        node('n5', 'assets', '', { 'rdfs:label': 'Without a name' }),
        node('n6', 'assets', '', { name: 'x' }),
      ],
      relationships: [
        { ...rdfGraph().relationships[0], fromId: 'n5', toId: 'n1' },
      ],
    };
    graph.rdf.baseIri = EX;
    graph.rdf.hidden = [
      [
        { node: 'n1' },
        { name: 'rdfs:label' },
        { text: 'Hund', language: 'sv' },
      ],
    ];
    delete graph.rdf.nodeLabels;
    return graph;
  };

  // What the version before this one exported for `olderGraph`
  const olderTriples = [
    'Alice_Smith | http://example.org/name | Alice | string',
    'Alice_Smith | label | Alice Smith | string',
    'Alice_Smith | type | NamedIndividual',
    'Bob_B | label | 5 | integer',
    'Bob_B | type | NamedIndividual',
    'Person | type | Class',
    'Stor_hund | comment | Barks | string',
    'Stor_hund | label | Big dog | en',
    'Stor_hund | label | Hound | string',
    'Stor_hund | label | Hund | sv',
    'Stor_hund | type | Class',
    'http://xmlns.com/foaf/0.1/Agent | label |  | string',
    'http://xmlns.com/foaf/0.1/Agent | type | Class',
    'n5 | label | Without a name | string',
    'n5 | type | NamedIndividual',
    'n5 | type | Stor_hund',
    'n6 | http://example.org/name | x | string',
    'n6 | type | NamedIndividual',
    'name | domain | Person',
    'name | range | string',
    'name | type | DatatypeProperty',
  ];

  it('opens an older diagram with the same statements and texts, once and for all (FR-033(g))', () => {
    const { graph } = constructGraphFromFile(olderGraph());
    expect(triples(graph)).toEqual(olderTriples);
    expect(withCanvasTexts(graph).nodes.map((n) => n.caption)).toEqual([
      'Person',
      // A node with its own rdfs:label shows it
      'Big dog',
      'foaf:Agent',
      'Alice Smith',
      'Bob B',
      'Without a name',
      '',
    ]);
    expect(graph.nodes.map((n) => labelOf(n, graph.rdf))).toEqual([
      '',
      'Big dog',
      '',
      'Alice Smith',
      '',
      'Without a name',
      '',
    ]);
    expect(graph.nodes[1]).toMatchObject({
      caption: 'Big dog',
      language: 'en',
      iri: 'Stor hund',
      properties: { 'rdfs:comment': 'Barks', 'rdfs:label ': 'Hound' },
    });

    // The next save and read change nothing
    const saved = JSON.parse(JSON.stringify(graph));
    expect(roundTrip(graph)).toEqual(saved);
    expect(triples(constructGraphFromFile(saved).graph)).toEqual(olderTriples);
  });

  it('keeps several labels with their languages', () => {
    const data = rdfGraph();
    data.nodes[0].language = 'en';
    data.nodes[0].properties = {
      'rdfs:label': '"Hund"@sv',
      'rdfs:label ': '"Chien"@fr',
    };
    expect(roundTrip(data)).toEqual(data);
  });

  it('keeps repeated rdfs values and "subproperty of" of a datatype property', () => {
    const data = rdfGraph();
    data.nodes[0].properties = {
      'rdfs:comment': 'One',
      'rdfs:comment ': 'Two',
      'rdfs:seeAlso': 'https://a.org/page',
      born: 'xsd:date',
    };
    data.rdf.objectProperties = [
      {
        name: 'born',
        functional: false,
        transitive: false,
        symmetric: false,
        subPropertyOf: 'started',
        inverseOf: '',
      },
    ];
    expect(roundTrip(data)).toEqual(data);
  });

  it('keeps the IRI, the label and its language, and leaves out faulty ones', () => {
    const data = rdfGraph();
    Object.assign(data.nodes[0], { iri: 'foaf:Dog', language: 'en-GB' });
    Object.assign(data.nodes[1], { nameOnly: true });
    expect(roundTrip(data)).toEqual(data);

    const faulty = rdfGraph();
    Object.assign(faulty.nodes[0], { iri: ' ', language: 'a b', nameOnly: 1 });
    Object.assign(faulty.nodes[1], { iri: 'foaf:Rex', nameOnly: true });
    const expected = rdfGraph();
    expected.nodes[1].iri = 'foaf:Rex';
    expect(roundTrip(faulty)).toEqual(expected);
  });
});

it('keeps classTables of an RDF diagram over save and reload, and gives an LPG diagram no such field (FR-043)', () => {
  const data = rdfGraph();
  data.rdf.classTables = true;
  expect(roundTrip(data).rdf.classTables).toBe(true);
  expect(roundTrip(rdfGraph()).rdf).not.toHaveProperty('classTables');
  expect(roundTrip(storedGraph())).not.toHaveProperty('rdf');
});
