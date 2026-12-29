import { checkImport, ImportRefusal, refusalText } from './notation';

const foaf = { prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' };
const ex = { prefix: 'ex', namespace: 'http://ex.org/' };
const settings = (name, functional) => ({ name, functional });
const rdfGraph = (nodes, rdf) => ({
  notation: 'RDF',
  nodes,
  relationships: [],
  rdf: {
    baseIri: 'http://example.org/',
    prefixes: [],
    objectProperties: [],
    ...rdf,
  },
});
const node = { id: 'n0', layer: 'ontology' };

const refusalOf = (action) => {
  try {
    action();
  } catch (e) {
    expect(e).toBeInstanceOf(ImportRefusal);
    return e;
  }
  throw new Error('Not refused');
};

it('takes over the settings of the file in an empty diagram', () => {
  const file = rdfGraph([node], { baseIri: 'http://b.org/', prefixes: [foaf] });
  expect(checkImport(rdfGraph([]), file)).toEqual({ rdf: file.rdf });
});

it('adds new prefixes and settings to a diagram with nodes', () => {
  const present = rdfGraph([node], {
    prefixes: [foaf],
    objectProperties: [settings('foaf:knows', true)],
  });
  const file = rdfGraph([node], {
    baseIri: 'http://b.org/',
    prefixes: [ex, foaf],
    objectProperties: [
      settings('http://xmlns.com/foaf/0.1/knows', false),
      settings('ex:owns', true),
    ],
  });
  expect(checkImport(present, file).rdf).toEqual({
    baseIri: 'http://example.org/',
    prefixes: [foaf, ex],
    objectProperties: [settings('foaf:knows', true), settings('ex:owns', true)],
  });
});

it('refuses a prefix with another namespace', () => {
  const present = rdfGraph([node], { prefixes: [foaf] });
  const file = rdfGraph([node], {
    prefixes: [{ ...foaf, namespace: 'http://other.org/' }],
  });
  const refusal = refusalOf(() => checkImport(present, file));
  expect(refusalText(refusal, 'import')).toEqual(
    'The prefix “foaf” has another namespace in the open diagram. Nothing was imported.'
  );
});

it('accepts LPG in LPG and refuses another notation', () => {
  const lpg = { nodes: [node] };
  expect(checkImport(lpg, lpg).rdf).toBeUndefined();
  expect(
    refusalText(
      refusalOf(() => checkImport(rdfGraph([]), lpg)),
      'import'
    )
  ).toEqual(
    'This is an LPG diagram, and the open diagram is RDF. Nothing was imported. Create an LPG diagram with New, then import into it.'
  );
  expect(
    refusalText(
      refusalOf(() => checkImport(lpg, rdfGraph([]))),
      'paste'
    )
  ).toEqual(
    'This is an RDF diagram, and the open diagram is LPG. Nothing was pasted. Create an RDF diagram with New, then paste into it.'
  );
});

it.each([
  [
    'unknown-notation',
    { notation: 'UML' },
    'The notation “UML” is not known. Nothing was imported.',
  ],
  [
    'no-layer',
    {},
    'A node has no layer, or one that is not known. Nothing was imported.',
  ],
  [
    'bad-base',
    { iri: 'x' },
    'The base IRI “x” is not valid. Nothing was imported.',
  ],
  [
    'bad-prefix',
    { prefix: '1' },
    'The prefix “1” or its namespace is not valid. Nothing was imported.',
  ],
])('has the text for %s', (refusalCase, values, text) => {
  expect(refusalText(new ImportRefusal(refusalCase, values), 'import')).toEqual(
    text
  );
});

it('takes the tables of an empty diagram from the open diagram, never from the file (FR-043)', () => {
  const tables = rdfGraph([node], { classTables: true });
  const circles = rdfGraph([node]);
  expect(checkImport(rdfGraph([]), tables).rdf).not.toHaveProperty(
    'classTables'
  );
  expect(
    checkImport(rdfGraph([], { classTables: true }), circles).rdf.classTables
  ).toBe(true);
});
