import { encodeLocal, isReserved, nameForIri, nameToIri } from './names';
import { mergeFilePrefixes } from './namespaces';

const rdf = {
  baseIri: 'http://example.org/',
  prefixes: [{ prefix: 'foaf', namespace: 'http://xmlns.com/foaf/0.1/' }],
};

it.each([
  ['Person', 'local', 'http://example.org/Person'],
  ['Stor  hund', 'local', 'http://example.org/Stor_hund'],
  ['Älg', 'local', 'http://example.org/Älg'],
  ['a/b?', 'local', 'http://example.org/a%2Fb%3F'],
  ['foaf:Person', 'prefixed', 'http://xmlns.com/foaf/0.1/Person'],
  ['rdf:type', 'prefixed', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'],
  ['urn:x:1', 'full', 'urn:x:1'],
  ['https://a.org/x y', 'full', 'https://a.org/x%20y'],
  ['https://a.org/%41%zz"', 'full', 'https://a.org/%41%25zz%22'],
  ['foaf:', 'local', 'http://example.org/foaf%3A'],
])('makes an IRI of %s', (name, kind, iri) => {
  expect(nameToIri(name, rdf)).toEqual({ iri, kind, unknownPrefix: false });
});

it('reports an unknown prefix and an empty name', () => {
  expect(nameToIri('foo:Bar', rdf)).toEqual({
    iri: 'http://example.org/foo%3ABar',
    kind: 'local',
    unknownPrefix: true,
  });
  expect(nameToIri('  ', rdf)).toMatchObject({ iri: null, kind: 'empty' });
});

it('encodes characters that are not allowed in a local name', () => {
  expect(encodeLocal(' a\n\tb ')).toEqual('a_b');
  expect(encodeLocal('50%')).toEqual('50%25');
  expect(encodeLocal(`"it's"!`)).toEqual('%22it%27s%22%21');
  expect(encodeLocal('🦌')).toEqual('%F0%9F%A6%8C');
  expect(encodeLocal('A\u0308lg')).toEqual('Älg');
  expect(encodeLocal('\ud800')).toEqual('%EF%BF%BD');
});

it('knows the reserved namespaces', () => {
  expect(isReserved(nameToIri('owl:sameAs', rdf).iri)).toBe(true);
  expect(isReserved(nameToIri('foaf:knows', rdf).iri)).toBe(false);
  expect(isReserved(null)).toBe(false);
});

describe('nameForIri (FR-024(a))', () => {
  const names = {
    baseIri: 'http://example.org/',
    prefixes: [
      { prefix: 'ex', namespace: 'http://example.org/vocab/' },
      { prefix: 'v', namespace: 'http://example.org/vocab/sub#' },
    ],
  };

  it.each([
    ['http://example.org/Person', 'Person'],
    ['http://example.org/vocab/Person', 'ex:Person'],
    ['http://example.org/vocab/sub#Person', 'v:Person'],
    ['http://other.example/Person', 'http://other.example/Person'],
    ['urn:x:1', 'urn:x:1'],
    ['mailto:a@example.org', null],
    ['http://example.org/a%20b', 'http://example.org/a%20b'],
  ])('names %s as %s', (iri, name) => {
    expect(nameForIri(iri, names)).toEqual(name);
  });
});

describe('mergeFilePrefixes (FR-024(b) to (d))', () => {
  const file = 'http://file.example/';
  const empty = (part = {}) => ({
    nodes: [],
    relationships: [],
    rdf: {
      baseIri: 'http://example.org/',
      prefixes: [],
      objectProperties: [],
      ...part,
    },
  });
  const drawn = (part, caption = 'a') => ({
    ...empty(part),
    nodes: [{ id: 'n0', caption, properties: {}, layer: 'ontology' }],
  });
  const merge = (graph, prefixes, base = null) => {
    const { rdf, renamedPrefixes } = mergeFilePrefixes(
      graph.rdf,
      {
        prefixes: Object.entries(prefixes).map(([prefix, iri]) => ({
          prefix,
          iri,
        })),
        base,
      },
      graph
    );
    return {
      baseIri: rdf.baseIri,
      prefixes: Object.fromEntries(
        rdf.prefixes.map(({ prefix, namespace }) => [prefix, namespace])
      ),
      renamed: renamedPrefixes,
    };
  };

  it('gives an empty diagram the empty prefix of the file, else its base', () => {
    expect(merge(empty(), { '': file + 'v#' }, file).baseIri).toEqual(
      file + 'v#'
    );
    expect(merge(empty(), {}, file).baseIri).toEqual(file);
    expect(merge(empty(), {}, 'http://file.example/x').baseIri).toEqual(
      'http://example.org/'
    );
  });

  it('keeps the base of a diagram with content and numbers the empty prefix', () => {
    const merged = merge(drawn(), { '': file }, file);
    expect(merged.baseIri).toEqual('http://example.org/');
    expect(merged.prefixes).toEqual({ ns1: file });
    expect(merged.renamed).toEqual([{ prefix: '', name: 'ns1' }]);
  });

  it('adds a free prefix, and uses the one the diagram has for a namespace', () => {
    const graph = drawn({ prefixes: [{ prefix: 'a', namespace: file }] });
    const merged = merge(graph, { b: file, c: file + 'c/' });
    expect(merged.prefixes).toEqual({ a: file, c: file + 'c/' });
    expect(merged.renamed).toEqual([{ prefix: 'b', name: 'a' }]);
  });

  it('numbers a prefix that has another namespace or that a name uses', () => {
    const graph = drawn(
      { prefixes: [{ prefix: 'ex', namespace: file + 'old/' }] },
      'foo:Bar'
    );
    const merged = merge(graph, { ex: file + 'ex/', foo: file + 'foo/' });
    expect(merged.prefixes).toEqual({
      ex: file + 'old/',
      ex2: file + 'ex/',
      foo2: file + 'foo/',
    });
    expect(nameToIri('foo:Bar', { ...graph.rdf }).unknownPrefix).toBe(true);
  });

  it('adds neither a reserved prefix nor an invalid namespace', () => {
    const merged = merge(drawn(), { http: file, x: 'relative/' });
    expect(merged.prefixes).toEqual({});
  });
});
