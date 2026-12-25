import { prefixInUse, validateNamespace, validatePrefix } from './namespaces';

it.each(['http://example.org/', 'https://a.org/x#', 'urn:example:'])(
  'accepts the namespace %s',
  (text) => expect(validateNamespace(text)).toBeNull()
);

it.each(['', 'example.org/', 'http://example.org', 'http://a b/', 'a:/', null])(
  'refuses the namespace %s',
  (text) => expect(validateNamespace(text)).toEqual('not-absolute')
);

it('validates a prefix', () => {
  const rdf = { prefixes: [{ prefix: 'foaf', namespace: 'http://a.org/' }] };
  const validate = (prefix, oldPrefix) =>
    validatePrefix(prefix, rdf, oldPrefix);
  expect(['ex', 'e.x-1_b', 'älg'].map((p) => validate(p))).toEqual([
    null,
    null,
    null,
  ]);
  expect(
    ['', '1a', '_a', 'a.', 'a b', 'a:', undefined].map((p) => validate(p))
  ).toEqual(Array(7).fill('syntax'));
  expect(['http', 'https', 'urn'].map((p) => validate(p))).toEqual(
    Array(3).fill('kept')
  );
  expect(['foaf', 'owl'].map((p) => validate(p))).toEqual(['exists', 'exists']);
  expect(validate('foaf', 'foaf')).toBeNull();
});

describe('prefixInUse', () => {
  const inUse = ({
    caption = 'A',
    properties = {},
    type = 'p',
    layer = 'ontology',
    objectProperties = [],
  }) =>
    prefixInUse('ex', {
      rdf: {
        baseIri: 'http://example.org/',
        prefixes: [{ prefix: 'ex', namespace: 'http://a.org/' }],
        objectProperties,
      },
      nodes: [{ id: 'a', layer, caption, properties }],
      relationships: [{ id: 'r', fromId: 'a', toId: 'a', type }],
    });

  it.each([
    ['a caption', { caption: ' ex:A' }],
    ['a predicate', { type: 'ex:p' }],
    ['a key', { properties: { 'ex:k': '' } }],
    ['a datatype', { layer: 'assets', properties: { k: '"1"^^ex:int' } }],
    ['the value of a class property', { properties: { k: 'ex:int' } }],
    ['a link', { layer: 'assets', properties: { 'rdfs:seeAlso': 'ex:a' } }],
    [
      'a setting of a datatype property on a class',
      {
        properties: { k: '' },
        objectProperties: [{ name: 'k', subPropertyOf: 'ex:q' }],
      },
    ],
    [
      'a setting of a drawn property',
      { objectProperties: [{ name: 'p', inverseOf: 'ex:q' }] },
    ],
    [
      'the name of the settings of a drawn property',
      {
        type: 'http://a.org/p',
        objectProperties: [{ name: 'ex:p', functional: true }],
      },
    ],
  ])('finds %s', (_, content) => expect(inUse(content)).toBe(true));

  it.each([
    ['nothing', {}],
    ['another prefix', { caption: 'exa:A' }],
    ['a plain value', { layer: 'assets', properties: { k: 'ex:int' } }],
    ['a label', { properties: { 'rdfs:label': 'ex:int' } }],
    [
      'a setting of a property that is not drawn',
      { objectProperties: [{ name: 'other', inverseOf: 'ex:q' }] },
    ],
  ])('does not count %s', (_, content) => expect(inUse(content)).toBe(false));
});
