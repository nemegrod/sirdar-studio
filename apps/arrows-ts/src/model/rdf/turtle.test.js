import { Parser } from 'n3';
import { turtleForDiagram } from './turtle';
import { warningText } from './warnings';

const both = { ontology: true, assets: true };
const onlyOntology = { ontology: true, assets: false };
const onlyAssets = { ontology: false, assets: true };

const namespaces = {
  '': 'http://example.org/',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  owl: 'http://www.w3.org/2002/07/owl#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  foaf: 'http://xmlns.com/foaf/0.1/',
};

const diagram = (nodes, relationships = [], rdf = {}) => ({
  notation: 'RDF',
  rdf: {
    baseIri: namespaces[''],
    prefixes: [{ prefix: 'foaf', namespace: namespaces.foaf }],
    objectProperties: [],
    ...rdf,
  },
  nodes,
  relationships: relationships.map(([fromId, type, toId], index) => ({
    id: 'r' + index,
    fromId,
    toId,
    type,
    properties: {},
  })),
});
const aClass = (id, properties = {}, caption = id) => ({
  id,
  layer: 'ontology',
  caption,
  properties,
});
const individual = (id, properties = {}, caption = id) => ({
  ...aClass(id, properties, caption),
  layer: 'assets',
});

const shorten = (iri) => {
  const [prefix, namespace] =
    Object.entries(namespaces).find(([, namespace]) =>
      iri.startsWith(namespace)
    ) || [];
  return namespace ? `${prefix}:${iri.substring(namespace.length)}` : iri;
};

// The triples as sorted lines. A union becomes the sorted list of its members.
const parse = (text) => {
  const quads = new Parser().parse(text);
  const valueOf = (subject, predicate) =>
    quads.find(
      (quad) =>
        quad.subject.equals(subject) &&
        shorten(quad.predicate.value) === predicate
    )?.object;
  const members = (list) =>
    list.value === namespaces.rdf + 'nil'
      ? []
      : [
          show(valueOf(list, 'rdf:first')),
          ...members(valueOf(list, 'rdf:rest')),
        ];
  const show = (term) => {
    if (term.termType === 'BlankNode') {
      const union = members(valueOf(term, 'owl:unionOf')).sort().join(' ');
      return `${show(valueOf(term, 'rdf:type'))}(${union})`;
    }
    if (term.termType === 'Literal') {
      const suffix = term.language || shorten(term.datatype.value);
      return `${JSON.stringify(term.value)} ${suffix}`;
    }
    return shorten(term.value);
  };
  return quads
    .filter(({ subject }) => subject.termType !== 'BlankNode')
    .map(({ subject, predicate, object }) =>
      [subject, predicate, object].map(show).join(' ')
    )
    .sort();
};

const triples = (graph, shown = both) =>
  parse(turtleForDiagram(graph, shown).text);
const warnings = (graph, shown = both) => {
  const { text, warnings } = turtleForDiagram(graph, shown);
  parse(text);
  return warnings.map(warningText);
};
const about = (subject, lines) =>
  lines.filter((line) => line.startsWith(subject + ' '));

const example = diagram(
  [
    aClass('n0', { name: 'xsd:string', 'birth date': 'xsd:date' }, 'Person'),
    aClass('n1', { name: 'xsd:string' }, 'Stor hund'),
    aClass('n2', { 'rdfs:comment': '"A thing"@en' }, 'foaf:Agent'),
    individual(
      'n3',
      { name: 'Anna', 'birth date': '2001-02-03', nick: '"Annie"@sv' },
      'anna'
    ),
    individual('n4', { weight: '"12"^^xsd:integer' }, 'rex'),
  ],
  [
    ['n0', 'rdfs:subClassOf', 'n2'],
    ['n0', 'owl:disjointWith', 'n1'],
    ['n0', 'owns', 'n1'],
    ['n2', 'owns', 'n1'],
    ['n3', 'rdf:type', 'n0'],
    ['n3', 'rdf:type', 'n2'],
    ['n4', 'rdf:type', 'n1'],
    ['n3', 'owns', 'n4'],
    ['n3', 'owns', 'n4'],
    ['n3', 'bor med', 'n4'],
  ],
  {
    objectProperties: [
      {
        name: 'owns',
        functional: true,
        transitive: true,
        symmetric: true,
        subPropertyOf: 'has',
        inverseOf: 'ownedBy',
      },
    ],
  }
);

const ontologyTriples = [
  ':Person rdf:type owl:Class',
  ':Person rdfs:label "Person" xsd:string',
  ':Person rdfs:subClassOf foaf:Agent',
  ':Person owl:disjointWith :Stor_hund',
  ':Stor_hund rdf:type owl:Class',
  ':Stor_hund rdfs:label "Stor hund" xsd:string',
  'foaf:Agent rdf:type owl:Class',
  'foaf:Agent rdfs:comment "A thing" en',
  ':owns rdf:type owl:ObjectProperty',
  ':owns rdf:type owl:FunctionalProperty',
  ':owns rdf:type owl:TransitiveProperty',
  ':owns rdf:type owl:SymmetricProperty',
  ':owns rdfs:domain owl:Class(:Person foaf:Agent)',
  ':owns rdfs:range :Stor_hund',
  ':owns rdfs:subPropertyOf :has',
  ':owns owl:inverseOf :ownedBy',
  ':name rdf:type owl:DatatypeProperty',
  ':name rdfs:domain owl:Class(:Person :Stor_hund)',
  ':name rdfs:range xsd:string',
  ':birth_date rdf:type owl:DatatypeProperty',
  ':birth_date rdfs:label "birth date" xsd:string',
  ':birth_date rdfs:domain :Person',
  ':birth_date rdfs:range xsd:date',
];
const assetsTriples = [
  ':anna rdf:type owl:NamedIndividual',
  ':anna rdfs:label "anna" xsd:string',
  ':anna rdf:type :Person',
  ':anna rdf:type foaf:Agent',
  ':anna :name "Anna" xsd:string',
  ':anna :birth_date "2001-02-03" xsd:date',
  ':anna :nick "Annie" sv',
  ':anna :owns :rex',
  ':anna :bor_med :rex',
  ':rex rdf:type owl:NamedIndividual',
  ':rex rdfs:label "rex" xsd:string',
  ':rex rdf:type :Stor_hund',
  ':rex :weight "12" xsd:integer',
];

it('writes both layers, each statement once and nothing else', () => {
  expect(triples(example)).toEqual(
    [...ontologyTriples, ...assetsTriples].sort()
  );
  expect(warnings(example)).toEqual([]);
});

it('writes only the shown layer', () => {
  expect(triples(example, onlyOntology)).toEqual([...ontologyTriples].sort());
  expect(triples(example, onlyAssets)).toEqual([...assetsTriples].sort());
});

it('writes readable text that is the same each time', () => {
  const graph = diagram(
    [aClass('n0', {}, 'foaf:Person'), individual('n1', { age: '7' }, 'anna')],
    [['n1', 'rdf:type', 'n0']]
  );
  const expected = `@base <http://example.org/> .
@prefix : <http://example.org/> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix foaf: <http://xmlns.com/foaf/0.1/> .

foaf:Person a owl:Class .

:anna a owl:NamedIndividual, foaf:Person ;
    rdfs:label "anna" ;
    :age "7" .
`;
  expect(turtleForDiagram(graph, both).text).toEqual(expected);
  expect(turtleForDiagram(graph, both).text).toEqual(expected);
  expect(turtleForDiagram(diagram([]), both).text).toEqual(
    '@base <http://example.org/> .\n@prefix : <http://example.org/> .\n'
  );
});

it('gives one range from the classes that have one, and a union of datatypes', () => {
  const lines = triples(
    diagram([
      aClass('A', { one: 'xsd:date', two: 'xsd:date', none: '' }),
      aClass('B', { one: '', two: 'xsd:gYear', none: 'text' }),
    ])
  );
  expect(about(':one', lines)).toContain(':one rdfs:range xsd:date');
  expect(about(':two', lines)).toContain(
    ':two rdfs:range rdfs:Datatype(xsd:date xsd:gYear)'
  );
  expect(lines.join('\n')).not.toContain(':none rdfs:range');
});

it('gives several ranges of an object property one union', () => {
  const lines = triples(
    diagram(
      [aClass('A'), aClass('B'), aClass('C')],
      [
        ['A', 'p', 'B'],
        ['A', 'p', 'C'],
      ]
    )
  );
  expect(about(':p', lines)).toEqual([
    ':p rdf:type owl:ObjectProperty',
    ':p rdfs:domain :A',
    ':p rdfs:range owl:Class(:B :C)',
  ]);
});

it('gives an IRI of both property kinds one domain and one range', () => {
  const lines = triples(
    diagram([aClass('A', { p: 'xsd:string' }), aClass('B')], [['B', 'p', 'A']])
  );
  expect(about(':p', lines)).toEqual([
    ':p rdf:type owl:DatatypeProperty',
    ':p rdf:type owl:ObjectProperty',
    ':p rdfs:domain owl:Class(:A :B)',
    ':p rdfs:range owl:Class(:A xsd:string)',
  ]);
});

it('writes the label with its language beside a fixed IRI, and combines nodes with one IRI', () => {
  const lines = triples(
    diagram([
      { ...aClass('a', {}, 'Big dog'), iri: 'foaf:Dog', language: 'en' },
      // Its text is a name, so it has no label
      aClass('d', {}, 'foaf:Agent'),
      individual('b', { p: '1' }, 'x'),
      individual('c', { p: '2' }, 'http://example.org/x'),
    ])
  );
  expect(lines).toEqual([
    ':x :p "1" xsd:string',
    ':x :p "2" xsd:string',
    ':x rdf:type owl:NamedIndividual',
    ':x rdfs:label "x" xsd:string',
    'foaf:Agent rdf:type owl:Class',
    'foaf:Dog rdf:type owl:Class',
    'foaf:Dog rdfs:label "Big dog" en',
  ]);
});

it('writes each label once, with its language (FR-033(f))', () => {
  const labels = { 'rdfs:label': '"Hund"@sv', 'rdfs:label ': '"Dog"@en' };
  const lines = triples(
    diagram([
      { ...aClass('a', labels, 'Dog'), language: 'en' },
      individual('b', { 'rdfs:label': '"Rex"@en' }, ''),
    ])
  );
  expect(lines).toEqual([
    ':Dog rdf:type owl:Class',
    ':Dog rdfs:label "Dog" en',
    ':Dog rdfs:label "Hund" sv',
    ':Rex rdf:type owl:NamedIndividual',
    ':Rex rdfs:label "Rex" en',
  ]);
});

describe('the datatype of a plain value', () => {
  const datatypeOf = (types, ranges) => {
    const graph = diagram(
      [
        ...Object.entries(ranges).map(([id, p]) => aClass(id, { p })),
        individual('x', { p: 'v' }),
      ],
      types.map((id) => ['x', 'rdf:type', id])
    );
    const results = [both, onlyAssets].map((shown) =>
      triples(graph, shown)
        .find((line) => line.startsWith(':x :p '))
        .split(' ')
        .pop()
    );
    expect(results[0]).toEqual(results[1]);
    return results[0];
  };

  it('counts two class nodes with one IRI as one class', () => {
    expect(
      datatypeOf(['A'], { A: '', 'http://example.org/A': 'xsd:date' })
    ).toEqual('xsd:date');
    expect(
      datatypeOf(['A'], {
        A: 'xsd:time',
        'http://example.org/A': 'xsd:date',
        B: 'xsd:date',
      })
    ).toEqual('xsd:string');
  });

  it.each([
    ['one from the classes', ['A'], { A: 'xsd:date', B: 'xsd:time' }, 'date'],
    ['no type, one elsewhere', [], { B: 'xsd:time' }, 'time'],
    ['classes give none', ['A'], { A: '', B: 'xsd:time' }, 'time'],
    ['several elsewhere', [], { A: 'xsd:date', B: 'xsd:time' }, 'string'],
    ['none anywhere', ['A'], { A: '' }, 'string'],
    [
      'several from the classes',
      ['A', 'B'],
      { A: 'xsd:date', B: 'xsd:time' },
      'string',
    ],
  ])('%s', (_, types, ranges, expected) =>
    expect(datatypeOf(types, ranges)).toEqual('xsd:' + expected)
  );
});

describe('difficult characters', () => {
  const texts = [
    'say "hi"',
    'back\\slash\\',
    'line\nbreak\r\n\ttab',
    'Älg 鹿 🦌',
    '<>{}|^`%\u0000\u007f',
    'trailing.',
    '\\u0041',
    `'""" # ; .`,
  ];

  it.each(['http://example.org/', 'http://example.org/x#', 'urn:example:'])(
    'are read back by n3 with the base IRI %s',
    (baseIri) => {
      const nodes = texts.flatMap((text, index) => [
        aClass('c' + index, { [text]: 'xsd:string' }, text),
        individual('i' + index, { value: text, [text]: text }, 'i ' + text),
        individual('f' + index, {}, 'https://a.org/' + text),
      ]);
      const graph = diagram(
        nodes,
        texts.flatMap((text, index) => [
          ['c' + index, 'p' + text, 'c0'],
          ['i' + index, 'q' + text, 'i0'],
        ]),
        { baseIri }
      );
      const quads = new Parser().parse(turtleForDiagram(graph, both).text);
      expect(
        quads
          .filter(({ predicate }) => predicate.value === baseIri + 'value')
          .map(({ object }) => object.value)
      ).toEqual(texts);
      // Captions and keys are read back as written, as labels
      const labels = quads
        .filter(
          ({ predicate }) => predicate.value === namespaces.rdfs + 'label'
        )
        .map(({ object }) => object.value);
      // A property that its IRI ends with unchanged needs no label (FR-019(b))
      texts.forEach((text) => {
        const changed = text !== 'trailing.';
        expect(labels).toContain(text.trim());
        expect(labels.includes(('p' + text).trim())).toBe(changed);
        expect(labels).toContain(('i ' + text).trim());
      });
      quads
        .filter(({ subject }) => subject.termType === 'NamedNode')
        .forEach(({ subject }) =>
          expect(subject.value).toMatch(/^(http:|https:|urn:)[^\s<>"{}|\\^`]+$/)
        );
    }
  );

  it('keeps the inner quotes and takes unfinished forms as they are', () => {
    const lines = triples(
      diagram([
        individual('x', {
          a: '"a "b" c"@sv-SE',
          b: '"a"@1x',
          c: '"a"^^rdf:langString',
          d: 'a@sv',
          e: '"a"^^https://a.org/t',
        }),
      ])
    );
    expect(lines).toEqual([
      ':x :a "a \\"b\\" c" sv-se',
      ':x :b "\\"a\\"@1x" xsd:string',
      ':x :c "\\"a\\"^^rdf:langString" xsd:string',
      ':x :d "a@sv" xsd:string',
      ':x :e "a" https://a.org/t',
      ':x rdf:type owl:NamedIndividual',
      ':x rdfs:label "x" xsd:string',
    ]);
  });
});

it('warns about each kind of case, in order, and leaves items out', () => {
  const graph = diagram(
    [
      aClass('A', { '': 'x', 'owl:x': 'y', k: 'text' }),
      aClass('B', {}, ''),
      individual('C', { v: '"1"^^foo:int', A: '1' }, 'foo:C'),
      individual('D', {}, 'foo:C'),
      individual('E', {}, ' '),
    ],
    [
      ['A', '', 'B'],
      ['C', 'rdfs:seeAlso', 'D'],
      ['A', 'bar:p', 'A'],
    ],
    { objectProperties: [{ name: 'bar:p', subPropertyOf: 'owl:x' }] }
  );
  expect(warnings(graph)).toEqual([
    'Arrow from “A” to class B: no predicate. Left out.',
    'Arrow from “foo:C” to “foo:C”: “rdfs:seeAlso” is reserved. Left out.',
    'Property “bar:p”: “Subproperty of” names “owl:x”, which is reserved. The setting is left out.',
    '“A”: a property without a key is left out.',
    '“A”: the key “owl:x” is reserved. Left out.',
    '“A”: “k” has no range, since “text” is not an xsd: name.',
    '“foo:C”: “v” has the datatype “foo:int”, which cannot be used. “"1"^^foo:int” is written as typed, as xsd:string.',
    '“foo:C”: “foo:C” has an unknown prefix and is added to the base IRI.',
    '“foo:C”: “foo:C” has an unknown prefix and is added to the base IRI.',
    '“A”: “bar:p” has an unknown prefix and is added to the base IRI.',
    'Individual E is empty: no label, IRI, properties or arrows. Left out.',
    'Class B has no label or IRI. Its IRI is made from the id.',
    '“foo:C”, “foo:C”: same IRI <http://example.org/foo%3AC>. Their statements are combined.',
    '<http://example.org/A> is used as class and datatype property.',
  ]);
  const text = triples(graph).join('\n');
  expect(text).toContain(':B rdf:type owl:Class');
  expect(text).not.toMatch(/:E |seeAlso|owl:x|subPropertyOf/);
  // Only what is shown gives warnings
  expect(warnings(graph, onlyAssets).join('\n')).not.toMatch(/“A”|class B/i);
});

it('writes every comment, links as IRIs, and "subproperty of" of a datatype property', () => {
  const graph = diagram(
    [
      aClass('A', {
        'rdfs:comment': 'One',
        'rdfs:comment ': '"Två"@sv',
        'rdfs:seeAlso': 'https://a.org/page',
        'rdfs:seeAlso ': 'foaf:Agent',
        'rdfs:seeAlso  ': '',
        birthDate: 'xsd:date',
      }),
      aClass('B', { birthDate: '' }),
      individual('x', { 'rdfs:isDefinedBy': 'foo:y', note: '1' }),
    ],
    [],
    {
      objectProperties: [
        // Only "subproperty of" counts for a datatype property
        { name: 'birthDate', subPropertyOf: 'note', functional: true },
      ],
    }
  );
  const lines = triples(graph);
  expect(about(':A', lines)).toEqual([
    ':A rdf:type owl:Class',
    ':A rdfs:comment "One" xsd:string',
    ':A rdfs:comment "Två" sv',
    ':A rdfs:label "A" xsd:string',
    ':A rdfs:seeAlso foaf:Agent',
    ':A rdfs:seeAlso https://a.org/page',
  ]);
  expect(about(':birthDate', lines)).toEqual([
    ':birthDate rdf:type owl:DatatypeProperty',
    ':birthDate rdfs:domain owl:Class(:A :B)',
    ':birthDate rdfs:range xsd:date',
    ':birthDate rdfs:subPropertyOf :note',
  ]);
  expect(lines).toContain(':x rdfs:isDefinedBy :foo%3Ay');
  expect(warnings(graph)).toEqual([
    '“x”: “foo:y” has an unknown prefix and is added to the base IRI.',
  ]);
});

it('counts a class that only a type refers to', () => {
  const graph = diagram(
    [aClass('A'), individual('x', { A: '1' })],
    [['x', 'rdf:type', 'A']]
  );
  expect(warnings(graph, onlyAssets)).toEqual([
    '<http://example.org/A> is used as class and datatype property.',
  ]);
});

it.each(['foo:int', 'int', '<http://a.org/int>', 'rdf:langString'])(
  'writes a value as typed when its datatype is %s',
  (datatype) => {
    const value = `"3"^^${datatype}`;
    const graph = diagram(
      [
        aClass('A', { p: 'xsd:integer', 'rdfs:label': value }),
        individual('x', { p: value }),
      ],
      [['x', 'rdf:type', 'A']]
    );
    const written = `${JSON.stringify(value)} xsd:string`;
    const lines = triples(graph);
    expect(lines).toContain(`:x :p ${written}`);
    expect(lines).toContain(`:A rdfs:label ${written}`);
    expect(warnings(graph)).toEqual(
      ['“A”: “rdfs:label”', '“x”: “p”'].map(
        (start) =>
          `${start} has the datatype “${datatype}”, which cannot be used. “${value}” is written as typed, as xsd:string.`
      )
    );
  }
);

it('gives an IRI of both property kinds one label', () => {
  const graph = diagram(
    [aClass('A', { 'has  part': 'xsd:string' }), aClass('B')],
    [['B', 'has part', 'A']]
  );
  expect(about(':has_part', triples(graph))).toEqual([
    ':has_part rdf:type owl:DatatypeProperty',
    ':has_part rdf:type owl:ObjectProperty',
    ':has_part rdfs:domain owl:Class(:A :B)',
    ':has_part rdfs:label "has part" xsd:string',
    ':has_part rdfs:range owl:Class(:A xsd:string)',
  ]);
  expect(warnings(graph)).toEqual([
    '<http://example.org/has_part> is used as object property and datatype property.',
  ]);
});

it.each([
  [
    'A',
    [':p owl:inverseOf :A'],
    '<http://example.org/A> is used as class and object property.',
  ],
  [
    'owl:x',
    [],
    'Property “p”: “Inverse of” names “owl:x”, which is reserved. The setting is left out.',
  ],
  [
    'foo:q',
    [':p owl:inverseOf :foo%3Aq'],
    'Property “p”: “Inverse of” names “foo:q”, which has an unknown prefix and is added to the base IRI.',
  ],
])('handles "Inverse of" with the name %s', (inverseOf, expected, warning) => {
  const graph = diagram([aClass('A')], [['A', 'p', 'A']], {
    objectProperties: [{ name: 'p', inverseOf }],
  });
  expect(about(':p', triples(graph))).toEqual([
    ...expected,
    ':p rdf:type owl:ObjectProperty',
    ':p rdfs:domain :A',
    ':p rdfs:range :A',
  ]);
  expect(warnings(graph)).toEqual([warning]);
  expect(warnings(graph, onlyAssets)).toEqual([]);
});

describe('hidden content', () => {
  const name = (value) => ({ name: value });
  const blank = (label) => ({ blank: label });
  const statement = (subject, predicate, object) => [
    subject,
    name(predicate),
    object,
  ];
  const withHidden = (hidden, nodes = [], relationships = []) =>
    diagram(nodes, relationships, { hidden });
  const count = (text) => new Parser().parse(text).length;

  it('belongs to Assets for an individual, otherwise to Ontology, with its blank nodes', () => {
    const graph = withHidden(
      [
        statement(name('Dog'), 'rdfs:seeAlso', blank('b1')),
        statement(blank('b1'), 'rdfs:comment', { text: 'about Dog' }),
        statement(name('rex'), 'foaf:age', { text: '3' }),
        statement(name('Elsewhere'), 'rdfs:seeAlso', name('rex')),
      ],
      [aClass('n0', {}, 'Dog'), individual('n1', {}, 'rex')]
    );
    const text = (shown) => turtleForDiagram(graph, shown).text;
    expect(text(onlyAssets)).toContain('foaf:age "3"');
    expect(text(onlyAssets)).not.toContain('about Dog');
    expect(text(onlyAssets)).not.toContain(':Elsewhere');
    expect(text(onlyOntology)).toContain('about Dog');
    expect(text(onlyOntology)).toContain(':Elsewhere rdfs:seeAlso :rex');
    expect(text(onlyOntology)).not.toContain('foaf:age');
    // The type and label of each node are drawn, and four are hidden
    expect(count(text(both))).toBe(8);
  });

  it('writes a blank node in place, and a shared one and a circle by label', () => {
    const graph = withHidden([
      statement(name('a'), 'p', blank('b1')),
      statement(blank('b1'), 'q', { text: 'once' }),
      statement(name('a'), 'p', blank('b2')),
      statement(name('c'), 'p', blank('b2')),
      statement(blank('b2'), 'q', { text: 'shared' }),
      statement(blank('b3'), 'next', blank('b4')),
      statement(blank('b4'), 'next', blank('b3')),
    ]);
    const { text } = turtleForDiagram(graph, both);
    const quads = new Parser().parse(text);
    expect(quads).toHaveLength(7);
    expect(text).toContain('[ :q "once" ]');
    const objectsOf = (subject) =>
      quads
        .filter((q) => q.subject.value === namespaces[''] + subject)
        .map((q) => q.object.value);
    expect(objectsOf('a')).toContain(objectsOf('c')[0]);
    const circle = quads.filter((q) => q.predicate.value.endsWith('next'));
    expect(circle[0].object.value).toBe(circle[1].subject.value);
    expect(circle[1].object.value).toBe(circle[0].subject.value);
  });

  it('writes a list of 10,000 members', () => {
    const members = 10000;
    const list = [statement(name('a'), 'p', blank('l0'))];
    for (let i = 0; i < members; i++) {
      list.push(
        statement(blank('l' + i), 'rdf:first', { text: String(i) }),
        statement(
          blank('l' + i),
          'rdf:rest',
          i + 1 < members ? blank('l' + (i + 1)) : name('rdf:nil')
        )
      );
    }
    const { text } = turtleForDiagram(withHidden(list), both);
    expect(text).toContain(':a :p ( "0" "1" ');
    expect(count(text)).toBe(list.length);
  });

  // `n3` refuses the escaped space, so the text is compared
  it('escapes a space in an IRI', () => {
    const graph = withHidden([
      statement(name('a'), 'p', { iri: 'http://other.example/a b' }),
    ]);
    expect(turtleForDiagram(graph, both).text).toContain(
      '<http://other.example/a\\u0020b>'
    );
  });

  it('writes a statement that is drawn and hidden once, and the same text again', () => {
    const graph = withHidden(
      [
        statement(name('Dog'), 'rdfs:subClassOf', name('Animal')),
        statement(name('Dog'), 'rdf:type', name('owl:Class')),
      ],
      [aClass('n0', {}, 'Dog'), aClass('n1', {}, 'Animal')],
      [['n0', 'rdfs:subClassOf', 'n1']]
    );
    const { text, warnings } = turtleForDiagram(graph, both);
    expect(count(text)).toBe(5);
    expect(warnings).toEqual([]);
    expect(turtleForDiagram(graph, both).text).toBe(text);
  });
});
