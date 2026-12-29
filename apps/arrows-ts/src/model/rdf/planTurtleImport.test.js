import { vi } from 'vitest';
import { applyMiddleware, createStore } from 'redux';
import thunk from 'redux-thunk';
import { Parser } from 'n3';
import reducer from '../../reducers';
import {
  connectNodes,
  deleteNodesAndRelationships,
  removeProperty,
  setRelationshipType,
} from '../../actions/graph';
import { undo } from '../../actions/history';
import { gettingGraphSucceeded } from '../../actions/storage';
import { getPresentGraph } from '../../selectors';
import { constructGraphFromFile } from '../../storage/constructGraphFromFile';
import { readTurtleFor } from '../../storage/readTurtle';
import { emptyGraph } from '../Graph';
import { Vector } from '../Vector';
import { nodeShape } from './classTable';
import { RDF as RDF_NOTATION } from './notation';
import { iriText } from './nodeNames';
import { planTurtleImport } from './planTurtleImport';
import { turtleForDiagram } from './turtle';
import { warningText } from './warnings';

// The import of Turtle (FR-021 to FR-025, NFR-010, LLD 5.09), through the real
// reader, planner and reducers. All names are invented.

vi.mock('../../selectors', async (original) => ({
  ...(await original()),
  getVisualGraph: () => ({ boundingBox: () => null }),
}));

const EX = 'http://example.org/';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const both = { ontology: true, assets: true };

const header = `@prefix : <http://example.org/> .
@prefix rdf: <${RDF}> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <${OWL}> .
@prefix xsd: <${XSD}> .
`;

const store = (graph = emptyGraph(RDF_NOTATION)) => {
  const result = createStore(reducer, applyMiddleware(thunk));
  result.dispatch(gettingGraphSucceeded(constructGraphFromFile(graph).graph));
  return result;
};
const current = (s) => getPresentGraph(s.getState());
const reload = (s) => store(JSON.parse(JSON.stringify(current(s))));

const plan = (s, text) =>
  planTurtleImport(current(s), readTurtleFor(current(s), text));
const importText = (s, text) => {
  const result = plan(s, text);
  if (!result.nothingNew) {
    s.dispatch({ ...result, type: 'IMPORT_TURTLE', category: 'GRAPH' });
  }
  return result;
};
const exported = (s) => turtleForDiagram(current(s), both);
const warnings = (s) => exported(s).warnings.map(warningText);

// Comparing graphs. A term is its IRI, a literal or `_:label`.
const termKey = (term) => {
  switch (term.termType) {
    case 'BlankNode':
      return '_:' + term.value;
    case 'Literal':
      return `${JSON.stringify(term.value)}@${term.language}^^${
        term.datatype.value
      }`;
    default:
      return `<${term.value}>`;
  }
};
const isBlank = (key) => key.startsWith('_:');

// The statements of a text, without repeats and with the members of each
// `owl:unionOf` list sorted
const triples = (text, baseIRI) => {
  const all = new Parser({ baseIRI })
    .parse(text)
    .map((q) => [q.subject, q.predicate, q.object].map(termKey));
  const find = (s, p) => all.find((t) => t[0] === s && t[1] === p);
  all
    .filter(([, p]) => p === `<${OWL}unionOf>`)
    .forEach(([, , head]) => {
      const cells = [];
      for (let cell = head; isBlank(cell); ) {
        const first = find(cell, `<${RDF}first>`);
        const rest = find(cell, `<${RDF}rest>`);
        if (!first || !rest) {
          break;
        }
        cells.push(first);
        cell = rest[2];
      }
      const members = cells.map((t) => t[2]).sort();
      cells.forEach((t, i) => (t[2] = members[i]));
    });
  return [...new Map(all.map((t) => [t.join(' '), t])).values()];
};

// The colour of each blank node, from its statements and those around it
const colours = (statements) => {
  const blanks = [...new Set(statements.flat().filter(isBlank))];
  let colour = new Map(blanks.map((blank) => [blank, '']));
  const about = new Map(blanks.map((blank) => [blank, []]));
  statements.forEach((statement) =>
    new Set(statement.filter(isBlank)).forEach((blank) =>
      about.get(blank).push(statement)
    )
  );
  const ids = new Map();
  const idOf = (signature) => {
    if (!ids.has(signature)) {
      ids.set(signature, 'c' + ids.size);
    }
    return ids.get(signature);
  };
  return () => {
    colour = new Map(
      blanks.map((blank) => [
        blank,
        idOf(
          about
            .get(blank)
            .map((statement) =>
              statement
                .map((key) =>
                  key === blank ? '*' : isBlank(key) ? colour.get(key) : key
                )
                .join(' ')
            )
            .sort()
            .join('\n')
        ),
      ])
    );
    return { colour, idOf };
  };
};

// The statements that are only in one of the two, after a search for a mapping
// of the blank nodes
const difference = (expected, actual) => {
  // Both sides share the ids of the signatures, so refine them together
  const tagged = (list, tag) =>
    list.map((t) => t.map((k) => (isBlank(k) ? `_:${tag}${k.slice(2)}` : k)));
  const left = tagged(expected, 'L');
  const right = tagged(actual, 'R');
  const refine = colours([...left, ...right]);
  const blanks = new Set([...left, ...right].flat().filter(isBlank));
  let colour = new Map();
  for (let i = 0; i <= Math.min(blanks.size, 250); i++) {
    colour = refine().colour;
  }

  const wanted = [...new Set(left.flat().filter(isBlank))];
  const offered = [...new Set(right.flat().filter(isBlank))];
  const mapping = new Map();
  const used = new Set();
  const rightKeys = new Set(right.map((t) => t.join(' ')));
  const holds = (blank) =>
    left
      .filter((t) => t.includes(blank))
      .every((t) => {
        const mapped = t.map((k) => (isBlank(k) ? mapping.get(k) : k));
        return mapped.includes(undefined) || rightKeys.has(mapped.join(' '));
      });
  let tries = 100000;
  const search = (i) => {
    if (i === wanted.length) {
      return true;
    }
    const blank = wanted[i];
    return offered.some((other) => {
      if (
        used.has(other) ||
        colour.get(other) !== colour.get(blank) ||
        tries-- < 0
      ) {
        return false;
      }
      mapping.set(blank, other);
      used.add(other);
      if (holds(blank) && search(i + 1)) {
        return true;
      }
      mapping.delete(blank);
      used.delete(other);
      return false;
    });
  };
  search(0);
  const mapped = left.map((t) =>
    t.map((k) => (isBlank(k) ? mapping.get(k) ?? k : k)).join(' ')
  );
  return {
    missing: mapped.filter((key) => !rightKeys.has(key)),
    additional: [...rightKeys].filter((key) => !mapped.includes(key)),
  };
};

const isAddedType = ([s, p, o]) =>
  !isBlank(s) &&
  p === `<${RDF}type>` &&
  [`<${OWL}Class>`, `<${OWL}NamedIndividual>`].includes(o);

// The export also types a union that the file leaves untyped (NFR-010(b)). These
// statements are taken out of both sides, and may not be fewer afterwards.
const withoutUnionTypes = (statements) => {
  const unions = new Set(
    statements
      .filter(([, p]) => p === `<${OWL}unionOf>`)
      .map(([subject]) => subject)
  );
  const isType = ([s, p, o]) =>
    unions.has(s) && p === `<${RDF}type>` && o === `<${OWL}Class>`;
  return {
    rest: statements.filter((t) => !isType(t)),
    types: statements.filter(isType).length,
  };
};

// Import into an empty diagram, save, reload and export (LLD 5.09). Gives the
// store after the reload.
const roundTrip = (text) => {
  const first = store();
  const { baseIri } = plan(first, text).rdf;
  importText(first, text);
  const s = reload(first);
  const expected = triples(text, baseIri);
  const known = new Set(expected.map((t) => t.join(' ')));
  const actual = triples(exported(s).text).filter(
    (t) => !isAddedType(t) || known.has(t.join(' '))
  );
  const wanted = withoutUnionTypes(expected);
  const given = withoutUnionTypes(actual);
  expect(difference(wanted.rest, given.rest)).toEqual({
    missing: [],
    additional: [],
  });
  expect(given.types).toBeGreaterThanOrEqual(wanted.types);
  expect(plan(first, text)).toEqual({ nothingNew: true });
  expect(plan(s, text)).toEqual({ nothingNew: true });
  return s;
};

const nestedBlankNodes = (depth) =>
  ':a :p ' + '[ :p '.repeat(depth) + '1' + ' ]'.repeat(depth) + ' .';
const nestedLists = (depth) =>
  ':b :q ' + '( '.repeat(depth) + ':x' + ' )'.repeat(depth) + ' .';

// The kinds of content in NFR-010(c)
const files = {
  'an ontology header, classes and individuals': `${header}
<http://example.org/onto> a owl:Ontology ; rdfs:label "Zoo" ;
  owl:versionInfo "1" ; owl:imports <http://other.example/onto> .
:Animal a owl:Class .
:Dog a owl:Class ; rdfs:subClassOf :Animal ; owl:disjointWith :Cat .
:Cat a rdfs:Class ; owl:equivalentClass :Feline .
:eats a owl:ObjectProperty , owl:TransitiveProperty ;
  rdfs:domain :Animal ; rdfs:range :Animal ;
  rdfs:subPropertyOf :uses , :needs ; owl:inverseOf :eatenBy ;
  rdfs:label "eats"@en .
:age a owl:DatatypeProperty ; rdfs:domain :Dog ; rdfs:range xsd:integer .
:rex a :Dog , owl:NamedIndividual ; :eats :tom ; :age 3 ;
  owl:sameAs :rexy .
:tom a :Cat .
`,
  'a thing that is both class and individual': `${header}
:Eagle a owl:Class , :Species ; :wings 2 .
:Species a owl:Class .
:harry a :Eagle .
`,
  'labels in several languages, quotes and line breaks': `${header}
:Dog a owl:Class ; rdfs:label "Dog"@en , "Hund"@sv , "Chien"@fr-CA , "Dog" ;
  rdfs:comment "a \\"good\\" boy\\nand \\\\ more" , """two
lines with "quotes" """ .
:rex a :Dog ; :says "\\"Woof\\"\\r\\n\\tnow" ; :motto "x\\"^^y" ; :empty "" .
`,
  'comments, links and properties of datatype properties': `${header}
:Dog a owl:Class ; rdfs:label "Dog"@en ;
  rdfs:comment "Barks" , "Skäller"@sv , "Barks a lot" ;
  rdfs:seeAlso <https://dogs.example/page> , :Cat , "a book" , [ :p 1 ] ,
    <mailto:a@example.org> ;
  rdfs:isDefinedBy <http://example.org/onto> .
:rex a :Dog ; rdfs:comment "One" , "Two" ; rdfs:seeAlso :fido ; :born "2020" .
:born a owl:DatatypeProperty , owl:FunctionalProperty ; rdfs:domain :Dog ;
  rdfs:range xsd:gYear ; rdfs:subPropertyOf :started , :other .
:weight a rdf:Property ; rdfs:domain :Dog ; rdfs:range xsd:decimal ;
  rdfs:subPropertyOf :size .
`,
  'typed literals and strings': `${header}
@prefix my: <http://types.example/> .
:rex a :Dog ; :n 3 ; :d 1.5 ; :b true ; :e 1.0e3 ;
  :when "2026-01-02"^^xsd:date ; :own "v"^^my:code ; :s "s"^^xsd:string ;
  :lang "x"@en-GB ; :local "y"^^:kind ; :full "z"^^<mailto:a@example.org> ;
  :odd "3"^^xsd:boolean .
`,
  'several domains and unions': `${header}
:owns a owl:ObjectProperty ;
  rdfs:domain :Person , :Company ,
    [ a owl:Class ; owl:unionOf ( :Club :Team ) ] ;
  rdfs:range [ owl:unionOf ( :House :Car :Boat ) ] .
:name a owl:DatatypeProperty ;
  rdfs:domain [ a owl:Class ; owl:unionOf ( :Person :Company ) ] ;
  rdfs:range xsd:string , xsd:token .
`,
  'restrictions, lists and nested blank nodes': `${header}
:Parent a owl:Class ;
  rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :hasChild ;
    owl:someValuesFrom [ owl:intersectionOf ( :Person [ a owl:Class ;
      owl:complementOf :Robot ] ) ] ] ;
  owl:oneOf ( :ann :bo "three" ( :deep ) ) .
:ann :address [ :street "Elm" ; :geo [ :lat 1 ] ] ; :list () .
_:shared :note "one" .
:ann :sees _:shared . :bo :sees _:shared .
_:x :next _:y . _:y :next _:x .
[] a :Person ; :knows :ann .
:p rdfs:domain [ owl:unionOf ( :Person :Person ) ] .
:q rdfs:domain [ a owl:Restriction ; owl:onProperty :q ] .
`,
  'names that the diagram cannot write': `${header}
<mailto:a@example.org> a :Person ; :p :b .
:a%20b a owl:Class .
<http://other.example/thing> :knows <urn:x:1> , <tel:123> .
<tag:x> <tag:y> <tag:z> .
owl:Thing rdfs:subClassOf rdfs:Resource .
`,
  'TriG with one graph for each statement': `${header}
:s1 { :s1 a :EntityStatement ; :about :acme ; :name _:name ;
  :source _:source . }
:s2 { :s2 a :EntityStatement ; :about :birch ; :source _:source . }
:s3 { :s3 a :OwnershipStatement ; :subject :birch ; :interestedParty :acme .
  :acme a :Entity . }
:s4 { :acme a :Entity . }
_:name :fullName "Acme Holdings"@en-GB .
_:source :sourceType "officialRegister" .
`,
  'N-Triples': `<http://example.org/a> <${RDF}type> <http://example.org/C> .
<http://example.org/a> <http://example.org/p> "x"@en .
<http://example.org/a> <http://example.org/q> _:n1 .
_:n1 <http://example.org/q> "1"^^<${XSD}integer> .
`,
  'blank nodes nested past 100 levels': header + nestedBlankNodes(130),
  'lists nested past 100 levels': header + nestedLists(130),
  'names of object members and markup': `${header}
@prefix constructor: <http://c.example/> .
:__proto__ a owl:Class ; rdfs:label "<img src=x onerror=alert(1)>" .
:constructor a owl:Class ; rdfs:subClassOf :toString .
:hasOwnProperty a owl:DatatypeProperty ; rdfs:domain :__proto__ .
:valueOf a owl:ObjectProperty ; rdfs:domain :__proto__ ;
  rdfs:range :constructor ; rdfs:subPropertyOf :__proto__ .
:x a :__proto__ ; :__proto__ "a" ; :constructor "b" ; :hasOwnProperty "c" ;
  constructor:prototype "<script>alert(1)</script>" ; :valueOf :y .
:y a :constructor .
`,
};

describe('the round trip of NFR-010', () => {
  it.each(Object.entries(files))('loses and adds nothing for %s', (_, text) => {
    roundTrip(text);
  });

  it('gives a label with a language beside another IRI back after save, export and import (FR-033)', () => {
    const graph = emptyGraph(RDF_NOTATION);
    const names = { caption: 'Big dog', iri: 'Hound', language: 'en-GB' };
    graph.nodes = [
      {
        id: 'n0',
        position: { x: 0, y: 0 },
        labels: [],
        properties: {},
        style: {},
        layer: 'ontology',
        ...names,
      },
    ];
    const saved = reload(store(graph));
    expect(current(saved).nodes[0]).toMatchObject(names);
    const { text } = exported(saved);

    const imported = store();
    importText(imported, text);
    const back = reload(imported);
    expect(current(back).nodes).toHaveLength(1);
    expect(current(back).nodes[0]).toMatchObject(names);
    expect(exported(back).text).toEqual(text);
  });

  it('gives several labels of a drawn node back after export and import, in their order (FR-033)', () => {
    const graph = emptyGraph(RDF_NOTATION);
    const names = {
      caption: 'Dog',
      language: 'en',
      properties: { 'rdfs:label': '"Hund"@sv', 'rdfs:label ': 'Chien' },
    };
    graph.nodes = [
      {
        id: 'n0',
        position: { x: 0, y: 0 },
        labels: [],
        style: {},
        layer: 'ontology',
        ...names,
      },
    ];
    const { text } = exported(store(graph));

    const imported = store();
    importText(imported, text);
    const back = reload(imported);
    expect(current(back).nodes).toMatchObject([names]);
    expect(exported(back).text).toEqual(text);
  });

  it('keeps names of object members harmless', () => {
    const before = Object.getOwnPropertyNames(Object.prototype).sort();
    const s = roundTrip(files['names of object members and markup']);
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
    current(s).nodes.forEach(({ properties }) => {
      expect(Object.getPrototypeOf(properties)).toBe(Object.prototype);
      Object.keys(properties).forEach((key) =>
        expect(key in Object.prototype).toBe(false)
      );
    });
  });
});

const byName = (s, name) =>
  current(s).nodes.find((n) => iriText(n, current(s).rdf) === name);
const arrows = (s) => {
  const { nodes, relationships, rdf } = current(s);
  const nameOf = (id) =>
    iriText(
      nodes.find((n) => n.id === id),
      rdf
    );
  return relationships
    .map((r) => `${nameOf(r.fromId)} ${r.type} ${nameOf(r.toId)}`)
    .sort();
};
const statements = (s, subject, predicate) =>
  triples(exported(s).text).filter(
    (t) => t[0] === `<${EX}${subject}>` && t[1] === `<${predicate}>`
  );
const DOMAIN = 'http://www.w3.org/2000/01/rdf-schema#domain';
const RANGE = 'http://www.w3.org/2000/01/rdf-schema#range';

// A domain or range as text, a union as "A or B", sorted
const stated = (s, property, predicate) => {
  const all = triples(exported(s).text);
  const one = (subject, p) =>
    all.find((t) => t[0] === subject && t[1] === `<${p}>`)?.[2];
  const members = (list) =>
    isBlank(list)
      ? [one(list, RDF + 'first'), ...members(one(list, RDF + 'rest'))]
      : [];
  const short = (key) => key.slice(1, -1).replace(EX, '').replace(XSD, 'xsd:');
  // One parse for all, since each parse labels blank nodes anew
  return all
    .filter(
      ([subject, p]) =>
        [subject, p].join() === `<${EX}${property}>,<${predicate}>`
    )
    .map(([, , o]) =>
      isBlank(o)
        ? members(one(o, OWL + 'unionOf'))
            .map(short)
            .sort()
            .join(' or ')
        : short(o)
    )
    .sort();
};

describe('the drawing (FR-022)', () => {
  it('draws classes, individuals, axioms, types, properties and literals', () => {
    const s = store();
    const { summary } = importText(
      s,
      files['an ontology header, classes and individuals']
    );
    expect(arrows(s)).toEqual(
      [
        'Animal eats Animal',
        'Dog owl:disjointWith Cat',
        'Dog rdfs:subClassOf Animal',
        'Cat owl:equivalentClass Feline',
        'rex owl:sameAs rexy',
        'rex eats tom',
        'rex rdf:type Dog',
        'tom rdf:type Cat',
      ].sort()
    );
    expect(byName(s, 'Dog').layer).toEqual('ontology');
    expect(byName(s, 'Dog').properties).toEqual({ age: 'xsd:integer' });
    expect(byName(s, 'rex').layer).toEqual('assets');
    expect(byName(s, 'rex').properties).toEqual({
      age: '"3"^^xsd:integer',
    });
    expect(current(s).rdf.objectProperties).toMatchObject([
      {
        name: 'eats',
        transitive: true,
        subPropertyOf: 'uses',
        inverseOf: 'eatenBy',
      },
    ]);
    expect(summary).toMatchObject({
      classes: 4,
      individuals: 3,
      arrows: 8,
      warnings: [],
      renamedPrefixes: [],
    });
    expect(summary.hidden).toEqual(current(s).rdf.hidden.length);
  });

  it('gives a node every label of the file, in its order (FR-022(h))', () => {
    const s = store();
    importText(s, files['labels in several languages, quotes and line breaks']);
    expect(byName(s, 'Dog')).toMatchObject({
      caption: 'Dog',
      language: 'en',
      iri: 'Dog',
      properties: {
        'rdfs:label': '"Hund"@sv',
        'rdfs:label ': '"Chien"@fr-CA',
        'rdfs:label  ': 'Dog',
        'rdfs:comment': 'a "good" boy\nand \\ more',
        'rdfs:comment ': 'two\nlines with "quotes" ',
      },
    });
    expect(
      (current(s).rdf.hidden ?? []).filter(
        ([, { name }]) => name === 'rdfs:label'
      )
    ).toEqual([]);
    expect(
      plan(s, files['labels in several languages, quotes and line breaks'])
    ).toEqual({ nothingNew: true });
    // A node without a label in the file has none
    expect(byName(s, 'rex')).toMatchObject({ caption: '', iri: 'rex' });
    // The label of a second file comes last
    const { summary } = importText(
      s,
      `${header}:Dog a owl:Class ; rdfs:label "Hound"@en .`
    );
    expect(byName(s, 'Dog')).toMatchObject({
      caption: 'Dog',
      language: 'en',
      properties: { 'rdfs:label   ': '"Hound"@en' },
    });
    expect(summary).toMatchObject({ classes: 0, arrows: 0, hidden: 0 });
  });

  it('adds a label after those of a node in the diagram, and never gives it another IRI (FR-022(b))', () => {
    const graph = drawnDiagram();
    graph.nodes[0].caption = 'Big dog';
    graph.nodes[1].caption = 'http://example.org/rex';
    const s = store(graph);
    importText(
      s,
      `${header}:Big_dog a owl:Class ; rdfs:label "Hound"@en .
:rex a :Big_dog ; rdfs:label "Rex the dog" .`
    );
    const [dog, rex] = current(s).nodes;
    const [before] = s.getState().graph.past[0].nodes;
    expect(dog).toEqual({
      ...before,
      properties: { ...before.properties, 'rdfs:label': '"Hound"@en' },
    });
    expect(rex).toMatchObject({
      caption: 'Rex the dog',
      iri: 'http://example.org/rex',
    });
    expect(current(s).nodes).toHaveLength(2);
    expect(current(s).rdf.hidden).toBeUndefined();
  });

  it('shows every comment and link, and "subproperty of" of a datatype property (FR-022(f) to (h))', () => {
    const s = store();
    importText(
      s,
      files['comments, links and properties of datatype properties']
    );
    // The IRI of a link does not become a node
    expect(current(s).nodes.map(({ iri }) => iri)).toEqual(['Dog', 'rex']);
    expect(arrows(s)).toEqual(['rex rdf:type Dog']);
    expect(byName(s, 'Dog').properties).toEqual({
      'rdfs:comment': 'Barks',
      'rdfs:comment ': '"Skäller"@sv',
      'rdfs:comment  ': 'Barks a lot',
      'rdfs:seeAlso': 'https://dogs.example/page',
      'rdfs:seeAlso ': 'Cat',
      'rdfs:isDefinedBy': 'onto',
      born: 'xsd:gYear',
    });
    expect(byName(s, 'rex').properties).toEqual({
      'rdfs:comment': 'One',
      'rdfs:comment ': 'Two',
      'rdfs:seeAlso': 'fido',
      born: '"2020"^^xsd:string',
    });
    expect(current(s).rdf.objectProperties).toEqual([
      expect.objectContaining({
        name: 'born',
        subPropertyOf: 'started',
        functional: false,
      }),
    ]);

    // A second file adds what is new and replaces nothing
    importText(
      s,
      `${header}:Dog a owl:Class ; rdfs:comment "Barks" , "New" .
:born rdfs:subPropertyOf :third .`
    );
    expect(byName(s, 'Dog').properties).toMatchObject({
      'rdfs:comment': 'Barks',
      'rdfs:comment   ': 'New',
    });
    expect(current(s).rdf.objectProperties).toMatchObject([
      { name: 'born', subPropertyOf: 'started' },
    ]);
  });

  it('keeps strings and datatypes as the file gives them (FR-022(i))', () => {
    const s = store();
    importText(s, files['typed literals and strings']);
    expect(byName(s, 'rex').properties).toEqual({
      n: '"3"^^xsd:integer',
      d: '"1.5"^^xsd:decimal',
      b: '"true"^^xsd:boolean',
      e: '"1.0e3"^^xsd:double',
      when: '"2026-01-02"^^xsd:date',
      own: '"v"^^my:code',
      s: 's',
      lang: '"x"@en-GB',
      local: '"y"^^http://example.org/kind',
      odd: '"3"^^xsd:boolean',
    });
  });

  it('keeps a plain string a string where the property has a datatype (OQ-39)', () => {
    const s = store();
    importText(
      s,
      `${header}
:Dog a owl:Class . :code a owl:DatatypeProperty ; rdfs:domain :Dog ;
  rdfs:range xsd:integer .`
    );
    importText(s, `${header}:rex a :Dog ; :code "42" .`);
    expect(byName(s, 'rex').properties.code).toEqual('"42"^^xsd:string');
    expect(statements(s, 'rex', EX + 'code').map((t) => t[2])).toEqual([
      `"42"@^^${XSD}string`,
    ]);
  });

  it('gives a plain string the only range of a later file, and keeps the string of the first', () => {
    const value = `${header}:rex a :Dog ; :code "42" .`;
    const s = store();
    importText(s, value);
    importText(
      s,
      `${header}
:code a owl:DatatypeProperty ; rdfs:domain :Dog ; rdfs:range xsd:integer .`
    );
    expect(statements(s, 'rex', EX + 'code').map((t) => t[2])).toEqual([
      `"42"@^^${XSD}integer`,
    ]);
    expect(importText(s, value).summary.hidden).toEqual(1);
    expect(statements(s, 'rex', EX + 'code')).toHaveLength(2);
    expect(plan(s, value)).toEqual({ nothingNew: true });
  });
});

describe('domains and ranges that disagree (FR-023)', () => {
  const property = (domain, range) => `${header}
:p a owl:ObjectProperty ${domain ? `; rdfs:domain ${domain}` : ''} ${
    range ? `; rdfs:range ${range}` : ''
  } .`;

  it('draws both, exports each as it was said, and warns', () => {
    const s = store();
    importText(s, property(':A', ':T'));
    const { summary } = importText(s, property(':B', ':T'));
    expect(arrows(s)).toEqual(['A p T', 'B p T']);
    expect(stated(s, 'p', DOMAIN)).toEqual(['A', 'B']);
    expect(stated(s, 'p', RANGE)).toEqual(['T']);
    expect(summary.warnings.map(warningText)).toEqual([
      '“p”: the domains disagree: A; B. Each is exported separately, so all of them apply.',
    ]);
    expect(warnings(reload(s))).toHaveLength(1);
  });

  it('takes a missing side from the diagram', () => {
    const s = store();
    importText(s, property(':A', ':T'));
    importText(s, property(':B'));
    expect(arrows(s)).toEqual(['A p T', 'B p T']);
    expect(stated(s, 'p', DOMAIN)).toEqual(['A', 'B']);
  });

  it('hides a repeated union, also in another order, and loses nothing', () => {
    const union = (...names) => `[ owl:unionOf ( ${names.join(' ')} ) ]`;
    for (const domain of [
      `${union(':A', ':B')} , ${union(':A', ':B')}`,
      `${union(':A', ':B')} , ${union(':B', ':A')}`,
      `${union(':A', ':B')} , ${union(':B', ':A')} , :C`,
    ]) {
      roundTrip(property(domain, ':T'));
    }
  });

  it('adds nothing for a repeated union that the diagram already has', () => {
    const s = store();
    importText(s, property('[ owl:unionOf ( :A :B ) ]', ':T'));
    expect(
      plan(
        s,
        property('[ owl:unionOf ( :A :B ) ] , [ owl:unionOf ( :B :A ) ]', ':T')
      )
    ).toEqual({ nothingNew: true });
  });

  it('draws a hidden domain that a second file gives a range for', () => {
    const s = store();
    importText(s, property(':A'));
    expect(current(s).relationships).toEqual([]);
    expect(current(s).rdf.hidden).toHaveLength(2);
    importText(s, property(':A', ':T'));
    expect(arrows(s)).toEqual(['A p T']);
    // The domain leaves hidden content, and with it the declaration of what is
    // now drawn (LLD 5.09, step 7)
    expect(current(s).rdf.hidden).toBeUndefined();
    expect(stated(s, 'p', DOMAIN)).toEqual(['A']);
    expect(warnings(s)).toEqual([]);
    s.dispatch(undo());
    expect(current(s).rdf.hidden).toHaveLength(2);
  });

  const about = (s, property) =>
    triples(exported(s).text).filter((t) => t[0] === `<${EX}${property}>`);
  const age = (domain) => `${header}
:A a owl:Class . :age a owl:DatatypeProperty ; ${domain}
  rdfs:range xsd:integer .`;

  it('no longer declares a property whose arrow is deleted', () => {
    const s = store();
    importText(s, property(':A'));
    importText(s, property(':A', ':T'));
    const [arrow] = current(s).relationships;
    s.dispatch(deleteNodesAndRelationships({}, { [arrow.id]: true }));
    expect(about(s, 'p')).toEqual([]);
  });

  it('drops the declaration of a datatype property that gets drawn, so that it goes with the key', () => {
    const s = store();
    importText(s, age(''));
    expect(current(s).rdf.hidden).toHaveLength(2);
    importText(s, age('rdfs:domain :A ;'));
    expect(current(s).rdf.hidden).toBeUndefined();
    expect(byName(s, 'A').properties).toEqual({ age: 'xsd:integer' });
    expect(about(s, 'age')).toHaveLength(3);
    const selection = {
      entities: [{ entityType: 'node', id: byName(s, 'A').id }],
    };
    s.dispatch(removeProperty(selection, 'age'));
    expect(about(s, 'age')).toEqual([]);
  });

  it('keeps the hidden declaration of a property that the user drew, if the file adds no domain or range', () => {
    const s = store();
    importText(s, property(':A'));
    importText(s, `${header}:A a owl:Class . :T a owl:Class .`);
    s.dispatch(connectNodes([byName(s, 'A').id], [byName(s, 'T').id]));
    const [arrow] = current(s).relationships;
    s.dispatch(
      setRelationshipType(
        { entities: [{ entityType: 'relationship', id: arrow.id }] },
        'p'
      )
    );
    expect(arrows(s)).toEqual(['A p T']);
    const stored = current(s).rdf.hidden;
    importText(s, `${property()} :B a owl:Class .`);
    expect(byName(s, 'B')).toBeDefined();
    expect(current(s).rdf.hidden).toEqual(stored);
  });

  it('keeps another hidden domain, exports both and warns', () => {
    const s = store();
    importText(s, property(':A'));
    importText(s, property(':B', ':T'));
    expect(stated(s, 'p', DOMAIN)).toEqual(['A', 'B']);
    expect(warnings(s)).toHaveLength(1);
  });

  it('hides another range of a datatype property', () => {
    const datatype = (range) => `${header}
:A a owl:Class . :age a owl:DatatypeProperty ; rdfs:domain :A ;
  rdfs:range ${range} .`;
    const s = store();
    importText(s, datatype('xsd:integer'));
    importText(s, datatype('xsd:string'));
    expect(byName(s, 'A').properties).toEqual({ age: 'xsd:integer' });
    expect(stated(s, 'age', RANGE)).toEqual(['xsd:integer', 'xsd:string']);
    expect(warnings(s)).toEqual([
      '“A”: the ranges of “age” disagree: xsd:integer is drawn and xsd:string is hidden. Both are exported.',
    ]);
  });
});

// A diagram with a large node, a hidden layer, a class radius and content that a
// file also speaks of
const drawnDiagram = () => {
  const graph = emptyGraph(RDF_NOTATION);
  const node = (id, caption, layer, x, y, style = {}, properties = {}) => ({
    id,
    caption,
    layer,
    position: { x, y },
    style,
    labels: [],
    properties,
  });
  graph.nodes = [
    node('n0', 'Dog', 'ontology', 0, 0, {
      radius: 400,
      'node-color': '#ff0000',
    }),
    node('n1', 'rex', 'assets', 900, -300, {}, { nick: 'R' }),
  ];
  graph.relationships = [
    {
      id: 'n0',
      fromId: 'n1',
      toId: 'n0',
      type: 'rdf:type',
      style: {},
      properties: {},
    },
  ];
  graph.hiddenLayers = ['ontology'];
  return graph;
};

const addition = `${header}
:rex a :Dog ; :nick "Rexie" ; :likes :tom , :bo , :cy .
:tom a :Dog . :bo a :Dog . :cy a :Cat .
:Dog rdfs:subClassOf :Animal .
`;

const radiusOf = (graph, n) => {
  const type = graph.relationships.find(
    (r) => r.fromId === n.id && r.type === 'rdf:type'
  );
  const inherited = graph.nodes.find((other) => other.id === type?.toId)?.style;
  const of = (key) =>
    Number(n.style[key] ?? inherited?.[key] ?? graph.style[key]);
  return of('radius') + of('border-width');
};

describe('import only adds (FR-021(e), FR-025)', () => {
  it('keeps what there is, places new nodes clear of everything, and is one undo step', () => {
    const s = store(drawnDiagram());
    const before = current(s);
    const { newNodeIds, summary } = importText(s, addition);
    const after = current(s);

    before.nodes.forEach((n) => {
      const same = after.nodes.find(({ id }) => id === n.id);
      expect(same).toMatchObject({
        caption: n.caption,
        layer: n.layer,
        position: n.position,
        style: n.style,
      });
      expect(same.properties).toEqual(n.properties);
    });
    expect(after.relationships.slice(0, 1)).toEqual(before.relationships);
    expect(after.hiddenLayers).toEqual(before.hiddenLayers);
    expect(newNodeIds).toHaveLength(5);
    expect(summary).toMatchObject({ classes: 2, individuals: 3, hidden: 1 });
    expect(new Set(after.nodes.map(({ id }) => id)).size).toEqual(7);

    after.nodes.forEach((a) =>
      after.nodes
        .filter((b) => newNodeIds.includes(a.id) && b.id !== a.id)
        .forEach((b) =>
          expect(
            Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y)
          ).toBeGreaterThanOrEqual(radiusOf(after, a) + radiusOf(after, b))
        )
    );

    s.dispatch(undo());
    expect(current(s)).toBe(before);
  });

  it('places classes drawn as tables clear of each other', () => {
    const empty = emptyGraph(RDF_NOTATION);
    const s = store(empty);
    // The setting of the table theme
    const graph = {
      ...current(s),
      rdf: { ...current(s).rdf, classTables: true },
    };
    const text =
      header +
      ['A', 'B', 'C', 'D', 'E']
        .map(
          (name, i) =>
            `:${name} a owl:Class .\n` +
            Array.from(
              { length: 3 * i },
              (_, j) =>
                `:${name}p${j} a owl:DatatypeProperty ; rdfs:domain :${name} ; rdfs:range xsd:string .\n`
            ).join('')
        )
        .join('');
    const { nodes, rdf } = planTurtleImport(graph, readTurtleFor(graph, text));
    const planned = { ...graph, nodes, rdf };
    const shapes = nodes.map((n) => nodeShape(n, planned));
    expect(shapes).toHaveLength(5);
    // High enough that circles of the width would not keep the tables apart
    expect(
      Math.max(...shapes.map(({ halfHeight }) => halfHeight))
    ).toBeGreaterThan(2 * shapes[0].halfWidth);
    nodes.forEach((a, i) =>
      nodes
        .slice(i + 1)
        .forEach((b, j) =>
          expect(
            shapes[i].distance(
              new Vector(
                b.position.x - a.position.x,
                b.position.y - a.position.y
              ),
              shapes[i + 1 + j]
            )
          ).toBeGreaterThan(0)
        )
    );
  });

  it('keeps every statement of the file and of the diagram', () => {
    const s = store(drawnDiagram());
    const had = triples(exported(s).text);
    importText(s, addition);
    const { missing } = difference(
      [...had, ...triples(addition)],
      triples(exported(reload(s)).text)
    );
    expect(missing).toEqual([]);
  });

  it('gives nothing new for the same file twice', () => {
    for (const text of Object.values(files)) {
      const s = store(drawnDiagram());
      importText(s, text);
      const once = current(s);
      expect(importText(s, text)).toEqual({ nothingNew: true });
      expect(current(s)).toBe(once);
      expect(plan(reload(s), text)).toEqual({ nothingNew: true });
    }
  });

  it('gives nothing new after the user has drawn a further domain', () => {
    const text = `${header}
:p a owl:ObjectProperty ; rdfs:domain :A ; rdfs:range :T .
:U a owl:Class .`;
    const s = store();
    importText(s, text);
    s.dispatch({
      category: 'GRAPH',
      type: 'CONNECT_NODES',
      newRelationshipIds: ['drawn'],
      sourceNodeIds: [byName(s, 'U').id],
      targetNodeIds: [byName(s, 'T').id],
    });
    s.dispatch({
      category: 'GRAPH',
      type: 'SET_RELATIONSHIP_TYPE',
      selection: {
        entities: [{ entityType: 'relationship', id: 'drawn' }],
      },
      relationshipType: 'p',
    });
    expect(stated(s, 'p', DOMAIN)).toEqual(['A or U']);
    expect(plan(s, text)).toEqual({ nothingNew: true });
  });

  it.each([
    ['an absolute empty prefix', '@prefix : <http://file.example/ns#> .'],
    ['the empty prefix <#>', '@prefix : <#> .'],
    ['the empty prefix <foo/>', '@prefix : <foo/> .'],
    ['an absolute @base', '@base <http://file.example/> .'],
    ['a relative @base', '@base <foo/> .'],
    ['no prefix or base', ''],
  ])('reads relative IRIs the same way twice, with %s', (_, start) => {
    const text = `${start}
<a> <p> <b> , <#c> . <d> <q> <a> .`;
    const s = store();
    importText(s, text);
    expect(current(s).nodes).toHaveLength(4);
    expect(plan(s, text)).toEqual({ nothingNew: true });
    expect(plan(reload(s), text)).toEqual({ nothingNew: true });
  });

  it('gives nothing new after a reload, with blank nodes, a datatype under the base and a hidden statement whose predicate is a node', () => {
    roundTrip(`${header}
:knows a owl:Class . :a :knows :b ; :w "1"^^:unit ;
  :at [ :x 1 ; :y [ :z 2 ] ] .`);
  });
});

describe('a text that cannot be read (FR-021(d))', () => {
  it('changes nothing and gives the line', () => {
    const s = store(drawnDiagram());
    const before = current(s);
    expect(() => importText(s, `${header}:a :b :c .\n:d :e .`)).toThrow(
      expect.objectContaining({
        case: 'bad-turtle',
        values: { format: 'Turtle', line: 7 },
      })
    );
    expect(current(s)).toBe(before);
  });
});

describe('at most 50,000 new arrows from domains and ranges (FR-022(e))', () => {
  const list = (prefix, count) =>
    Array.from({ length: count }, (_, i) => `:${prefix}${i}`).join(' ');
  const union = (prefix, count) =>
    `[ a owl:Class ; owl:unionOf ( ${list(prefix, count)} ) ]`;
  const property = (name, domains, ranges) =>
    `:${name} a owl:ObjectProperty ; rdfs:domain ${union('d', domains)} ;
  rdfs:range ${union('r', ranges)} .\n`;
  const members = (s) => (exported(s).text.match(/:[dr]\d+\b/g) || []).length;

  // Skipped by DES-043: above 500 nodes or 2,000 arrows
  it.skip('draws exactly 50,000', () => {
    const s = store();
    const { summary } = importText(s, header + property('p', 250, 200));
    expect(current(s).relationships).toHaveLength(50000);
    expect(summary).toMatchObject({ hidden: 0, arrowLimitReached: false });
  }, 60000);

  it('hides a property that does not fit, and exports it', () => {
    const s = store();
    const text = header + property('p', 251, 200);
    const { summary } = importText(s, text);
    expect(current(s).relationships).toHaveLength(0);
    expect(summary.arrowLimitReached).toBe(true);
    expect(summary.hidden).toBeGreaterThan(0);
    expect(stated(s, 'p', DOMAIN)[0].split(' or ')).toHaveLength(251);
    expect(stated(s, 'p', RANGE)[0].split(' or ')).toHaveLength(200);
    expect(members(s)).toBeGreaterThanOrEqual(451);
  }, 60000);

  // Skipped by DES-043: above 500 nodes or 2,000 arrows
  it.skip('counts the arrows of all properties of one import together', () => {
    const s = store();
    const { summary } = importText(
      s,
      header + property('p', 200, 200) + property('q', 101, 100)
    );
    expect(current(s).relationships).toHaveLength(40000);
    expect(current(s).relationships.every((r) => r.type === 'p')).toBe(true);
    expect(summary.arrowLimitReached).toBe(true);
    expect(stated(s, 'q', DOMAIN)[0].split(' or ')).toHaveLength(101);
  }, 60000);

  // Skipped by DES-043: above 500 nodes or 2,000 arrows
  it.skip('does not count pairs that the diagram already has', () => {
    const s = store();
    importText(
      s,
      `${header}:p a owl:ObjectProperty ; rdfs:domain :d0 ;
  rdfs:range ${union('r', 200)} .`
    );
    expect(current(s).relationships).toHaveLength(200);
    // 251 by 200 pairs, of which the diagram has 200
    const { summary } = importText(s, header + property('p', 251, 200));
    expect(current(s).relationships).toHaveLength(50200);
    expect(summary.arrowLimitReached).toBe(false);
  }, 60000);
});
