import { missingFrom } from './matching';

// Comparing statements with blank nodes (LLD 5.10)

const b = (blank) => ({ blank });
const i = (name) => ({ iri: 'http://example.org/' + name });
const lit = (text, language) => ({ text, ...(language && { language }) });

const restriction = (label, filler = 'Company') => [
  [i('Person'), i('subClassOf'), b(label)],
  [b(label), i('onProperty'), i('worksFor')],
  [b(label), i('someValuesFrom'), i(filler)],
];
const circle = (x, y, z) => [
  [b(x), i('next'), b(y)],
  [b(y), i('next'), b(z)],
  [b(z), i('next'), b(x)],
  [b(x), i('name'), lit('start')],
];

it('compares statements without blank nodes by IRI and literal, with tags in any case', () => {
  const present = [
    [i('a'), i('p'), i('b')],
    [i('a'), i('label'), lit('x', 'en-GB')],
  ];
  const added = [
    [i('a'), i('p'), i('b')],
    [i('a'), i('label'), lit('x', 'en-gb')],
    [i('a'), i('label'), lit('x')],
    [i('b'), i('p'), i('a')],
  ];
  expect(missingFrom(present, added)).toEqual(added.slice(2));
});

it('finds an equal group with other labels', () => {
  expect(missingFrom(restriction('b1'), restriction('x9'))).toEqual([]);
});

it('adds the whole group when one of its statements differs', () => {
  const added = restriction('x', 'School');
  expect(missingFrom(restriction('b1'), added)).toEqual(added);
});

it('lets a present group account for only one of two equal ones', () => {
  const added = [...restriction('x'), ...restriction('y').slice(1)];
  added.push([i('Person'), i('subClassOf'), b('y')]);
  // The two share a named subject but no blank node, so they are two groups
  expect(missingFrom(restriction('b1'), added)).toHaveLength(3);
});

it('finds a circle of blank nodes again, and tells it from a chain', () => {
  expect(missingFrom(circle('a', 'b', 'c'), circle('z', 'x', 'y'))).toEqual([]);
  const chain = circle('a', 'b', 'c');
  chain[2] = [b('c'), i('next'), b('c')];
  expect(missingFrom(circle('a', 'b', 'c'), chain)).toEqual(chain);
});

// Two groups of 2 * 8 blank nodes that all look alike from their neighbours:
// one circle of 16 against two circles of 8 that share a subject
const ring = (prefix, size) =>
  Array.from({ length: size }, (_, n) => [
    b(prefix + n),
    i('next'),
    b(prefix + ((n + 1) % size)),
  ]);
const hub = (statements) => [
  ...statements,
  ...[...new Set(statements.map(([s]) => s.blank))].map((label) => [
    i('hub'),
    i('has'),
    b(label),
  ]),
];

it('counts groups that are too alike to compare as missing, and does so quickly', () => {
  const present = hub([...ring('a', 8), ...ring('c', 8)]);
  const added = hub(ring('x', 16));
  const started = Date.now();
  expect(missingFrom(present, added)).toEqual(added);
  expect(Date.now() - started).toBeLessThan(2000);
});
