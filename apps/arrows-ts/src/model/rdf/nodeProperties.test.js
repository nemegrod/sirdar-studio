import { emptyGraph } from '../Graph';
import { joinText, splitText } from './literals';
import {
  freeKey,
  otherClasses,
  ownProperties,
  propertyChoices,
  rdfsLinks,
  superclasses,
  textValues,
  valueType,
  writeValue,
} from './nodeProperties';

// What the panel needs about the properties of a node (FR-034 to FR-036)

const node = (id, layer, properties = {}) => ({
  id,
  layer,
  caption: id,
  position: { x: 0, y: 0 },
  labels: [],
  properties,
  style: {},
});
const arrow = (id, fromId, type, toId) => ({
  id,
  fromId,
  toId,
  type,
  properties: {},
  style: {},
});
const graph = {
  ...emptyGraph('RDF'),
  nodes: [
    node('Dog', 'ontology', { weight: 'xsd:decimal', born: 'xsd:date' }),
    node('Animal', 'ontology', { age: 'xsd:integer', 'rdfs:comment': 'x' }),
    node('Cat', 'ontology', { lives: '' }),
    node('rex', 'assets', { born: '2020-01-01', 'rdfs:comment': 'Good' }),
    node('tom', 'assets', { nick: 'T', ' weight': '4' }),
    node('loose', 'assets'),
  ],
  relationships: [
    arrow('r0', 'rex', 'rdf:type', 'Dog'),
    arrow('r1', 'Dog', 'rdfs:subClassOf', 'Animal'),
    arrow('r2', 'Dog', 'likes', 'Cat'),
  ],
};
const find = (id) => graph.nodes.find((other) => other.id === id);

it('lists the properties of the classes first, then others, then rdfs (FR-036(b))', () => {
  const rdfs = {
    title: 'rdfs',
    names: ['rdfs:comment', 'rdfs:seeAlso', 'rdfs:isDefinedBy'],
  };
  expect(propertyChoices(graph, 'rex')).toEqual([
    { title: 'From its classes', names: ['weight'] },
    // Superclasses do not count
    { title: 'Others in this diagram', names: ['age', 'lives', 'nick'] },
    rdfs,
  ]);
  expect(propertyChoices(graph, 'loose')).toEqual([
    {
      title: 'Others in this diagram',
      names: ['age', 'born', 'lives', 'nick', 'weight'],
    },
    rdfs,
  ]);
});

it.each([
  ['born', '2020', { case: 'ontology', type: 'xsd:date', text: '2020' }],
  [
    'born',
    '"2020"^^xsd:gYear',
    { case: 'own', type: 'xsd:gYear', text: '2020' },
  ],
  [
    'nick',
    '"7"^^xsd:integer',
    { case: 'choose', type: 'xsd:integer', text: '7' },
  ],
  ['nick', 'T', { case: 'choose', text: 'T' }],
  ['born', '"då"@sv', { case: 'written', text: '"då"@sv' }],
  ['born', '"1"^^foo:x', { case: 'written', text: '"1"^^foo:x' }],
])('gives the type of %s with the value %s (FR-036(d))', (key, value, type) => {
  const rex = { ...find('rex'), properties: { [key]: value } };
  expect(valueType(graph, rex, key)).toEqual(type);
  // Saving the parts again gives the same value
  if (type.case !== 'ontology') {
    expect(writeValue(type.text, type.type)).toEqual(value);
  }
});

it('separates the rdfs links from the other properties and finds a free key', () => {
  const notes = node('n', 'ontology', {
    'rdfs:seeAlso': 'a',
    '': '',
    'rdfs:comment': 'One',
    'rdfs:comment ': 'Two',
    'rdfs:label': '',
  });
  expect(rdfsLinks(notes, graph.rdf)).toEqual([
    { key: 'rdfs:seeAlso', name: 'rdfs:seeAlso', value: 'a' },
  ]);
  expect(ownProperties(notes, graph.rdf)).toEqual([{ key: '', value: '' }]);
  expect(freeKey(notes, 'rdfs:comment')).toEqual('rdfs:comment  ');
});

it('finds the superclasses and the classes that can be added', () => {
  expect(superclasses(graph, 'Dog')).toEqual([
    { relationshipId: 'r1', node: find('Animal') },
  ]);
  expect(otherClasses(graph, 'Dog')).toEqual([
    { id: 'Cat', text: 'Cat', detail: ':Cat' },
  ]);
});

it.each([
  ['Hund', 'Hund', ''],
  ['"Hund"@sv', 'Hund', 'sv'],
  ['"a "big"\ndog"@en-GB', 'a "big"\ndog', 'en-GB'],
  ['"5"^^xsd:integer', '"5"^^xsd:integer', ''],
  ['"5"^^foo:x', '"5"^^foo:x', ''],
  ['', '', ''],
])(
  'splits %o into text and language, and joins it again',
  (value, ...parts) => {
    const { text, language } = splitText(value, graph.rdf);
    expect([text, language]).toEqual(parts);
    expect(joinText(text, language)).toBe(value);
    expect(
      textValues(
        node('n', 'ontology', { 'rdfs:label ': value }),
        'rdfs:label',
        graph.rdf
      )
    ).toEqual([{ key: 'rdfs:label ', text, language }]);
  }
);
