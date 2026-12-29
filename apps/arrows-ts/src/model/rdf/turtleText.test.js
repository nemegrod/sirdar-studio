import {
  formatOfFile,
  isTooLarge,
  maxTurtleBytes,
  startsAsTurtle,
} from './turtleText';

// Recognising Turtle and the size limit (FR-021(b) and (f), LLD 5.09). All names
// are invented.

describe('startsAsTurtle', () => {
  it.each([
    '@prefix ex: <http://example.org/> .',
    '@base <http://example.org/> .',
    'PREFIX ex: <http://example.org/>',
    'prefix : <foo/>',
    'BASE <http://example.org/>',
    '# a comment\n\n  \r\n# another\n@prefix : <a#> .',
  ])('takes %j in both notations', (text) => {
    expect(startsAsTurtle(text, { rdf: true })).toBe(true);
    expect(startsAsTurtle(text, { rdf: false })).toBe(true);
  });

  it.each(['data.ttl', 'DATA.NT', 'data.trig', 'data.nq'])(
    'takes any text of the file %s',
    (fileName) => {
      expect(startsAsTurtle('anything', { fileName, rdf: false })).toBe(true);
    }
  );

  it('takes an absolute IRI in angle brackets only for RDF', () => {
    const text = '# c\n<http://example.org/a> <http://example.org/p> .';
    expect(startsAsTurtle(text, { rdf: true })).toBe(true);
    expect(startsAsTurtle(text, { rdf: false })).toBe(false);
  });

  it.each([
    'Prefix the name with a letter',
    'Base camp at <the lake>',
    'PREFIX ex: without an IRI',
    '@anna said hello',
    '<p>markup</p>',
    '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    '{"nodes": [], "relationships": []}',
    '',
  ])('leaves %j alone', (text) => {
    expect(startsAsTurtle(text, { rdf: true })).toBe(false);
  });
});

describe('formatOfFile', () => {
  it.each([
    ['data.ttl', 'Turtle'],
    ['data.nt', 'Turtle'],
    ['DATA.TriG', 'TriG'],
    ['data.nq', 'N-Quads'],
    ['data.json', undefined],
    ['nq', undefined],
    [undefined, undefined],
  ])('gives the format of %s', (fileName, format) => {
    expect(formatOfFile(fileName)).toEqual(format);
  });
});

describe('the limit of 2 MB', () => {
  it('is 2 MB, counted in bytes of UTF-8', () => {
    expect(maxTurtleBytes).toBe(2 * 1024 * 1024);
    expect(isTooLarge('a'.repeat(maxTurtleBytes))).toBe(false);
    expect(isTooLarge('a'.repeat(maxTurtleBytes + 1))).toBe(true);
    // Two bytes each
    expect(isTooLarge('ö'.repeat(maxTurtleBytes / 2))).toBe(false);
    expect(isTooLarge('ö'.repeat(maxTurtleBytes / 2) + 'a')).toBe(true);
  });
});
