import {
  arrowKind,
  choosePredicate,
  getPropertySettings,
  otherObjectProperties,
  predicateGroups,
} from './predicates';

const node = (id, layer, caption = id) => ({
  id,
  layer,
  caption,
  properties: {},
});
const arrow = (id, fromId, toId, type) => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
});

const graph = {
  notation: 'RDF',
  rdf: {
    baseIri: 'http://example.org/',
    prefixes: [],
    objectProperties: [
      { name: 'worksAt', functional: true, subPropertyOf: '', inverseOf: 'x' },
      {
        name: 'http://example.org/worksAt',
        transitive: true,
        subPropertyOf: 'knows',
        inverseOf: 'y',
      },
    ],
  },
  nodes: [
    node('Person', 'ontology'),
    node('Company', 'ontology'),
    node('City', 'ontology'),
    node('anna', 'assets'),
    node('acme', 'assets'),
  ],
  relationships: [
    arrow('c1', 'Person', 'Company', 'worksAt'),
    arrow('c2', 'Person', 'Person', 'knows'),
    arrow('c3', 'Company', 'City', 'basedIn'),
    arrow('c4', 'Person', 'City', 'http://example.org/worksAt'),
    arrow('c5', 'Person', 'Company', 'rdfs:subClassOf'),
    arrow('c6', 'Person', 'Company', ''),
    // Domain and range of "linked" match through two different arrows
    arrow('c7', 'Person', 'City', 'linked'),
    arrow('c8', 'City', 'Company', 'linked'),
    arrow('t1', 'anna', 'Person', 'rdf:type'),
    arrow('t2', 'acme', 'Company', 'rdf:type'),
    arrow('i1', 'anna', 'acme', ''),
    arrow('i2', 'anna', 'acme', 'visits'),
    arrow('i3', 'anna', 'acme', 'knows'),
    arrow('i4', 'anna', 'acme', 'owl:sameAs'),
    arrow('i5', 'acme', 'anna', 'admires'),
  ],
};

it('tells the kind of an arrow', () => {
  const [aClass, , , individual] = graph.nodes;
  expect(arrowKind(aClass, aClass)).toEqual('classes');
  expect(arrowKind(individual, individual)).toEqual('individuals');
  expect(arrowKind(aClass, individual)).toEqual('type');
});

it('lists axioms and object properties between classes', () => {
  expect(predicateGroups(graph, ['c6'])).toEqual([
    {
      title: 'Axioms',
      names: ['rdfs:subClassOf', 'owl:equivalentClass', 'owl:disjointWith'],
    },
    {
      title: 'Object properties',
      names: ['basedIn', 'knows', 'linked', 'worksAt'],
    },
  ]);
});

it('lists predicates between individuals, matching ones first', () => {
  expect(predicateGroups(graph, ['i1'])).toEqual([
    { title: 'Matching the types', names: ['linked', 'worksAt'] },
    { title: 'Other object properties', names: ['basedIn', 'knows'] },
    { title: 'Also used in this diagram', names: ['admires', 'visits'] },
    { title: 'Identity', names: ['owl:sameAs'] },
  ]);
});

it('leaves out empty groups and has no list for a type', () => {
  const small = {
    ...graph,
    relationships: [arrow('i1', 'anna', 'acme', '')],
  };
  expect(predicateGroups(small, ['i1'])).toEqual([
    { title: 'Identity', names: ['owl:sameAs'] },
  ]);
  expect(predicateGroups(graph, ['t1'])).toEqual([]);
});

it('chooses a listed or new name and refuses a reserved one', () => {
  const groups = predicateGroups(graph, ['i1']);
  const choose = (text) => choosePredicate(text, groups, graph.rdf);
  expect(choose('http://example.org/worksAt')).toEqual({ name: 'worksAt' });
  expect(choose('http://www.w3.org/2002/07/owl#sameAs')).toEqual({
    name: 'owl:sameAs',
  });
  expect(choose(' likes ')).toEqual({ name: 'likes' });
  expect(choose('rdfs:subClassOf')).toEqual({ refused: 'reserved' });
  expect(choose('http://www.w3.org/2000/01/rdf-schema#label')).toEqual({
    refused: 'reserved',
  });
  expect(choose('  ')).toEqual({});
});

it('combines the settings of an object property by IRI', () => {
  expect(getPropertySettings(graph, ' worksAt')).toEqual({
    functional: true,
    transitive: true,
    symmetric: false,
    subPropertyOf: 'knows',
    inverseOf: 'x',
  });
  expect(getPropertySettings(graph, '').functional).toBe(false);
});

it('lists the other object properties, also when itself is a full IRI', () => {
  const others = [
    { title: 'Object properties', names: ['basedIn', 'knows', 'linked'] },
  ];
  expect(otherObjectProperties(graph, 'worksAt')).toEqual(others);
  expect(otherObjectProperties(graph, 'http://example.org/worksAt')).toEqual(
    others
  );
  expect(
    otherObjectProperties({ ...graph, relationships: [] }, 'worksAt')
  ).toEqual([]);
});
