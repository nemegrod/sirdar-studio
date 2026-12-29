import { emptyGraph } from '../model/Graph';
import { RDF } from '../model/rdf/notation';
import { maxTurtleStatements } from '../model/rdf/turtleText';
import { readTurtle, readTurtleFor } from './readTurtle';

// Reading Turtle and N-Triples (FR-021(d), FR-024(e), LLD 5.09). All names are
// invented.

const EX = 'http://example.org/';
const base = 'http://base.example/';

const lineOfFault = (text) => {
  try {
    readTurtle(text, base);
  } catch (error) {
    return [error.case, error.values.line];
  }
  return 'no fault';
};

describe('readTurtle', () => {
  it('gives the statements in order, the prefixes and the first base', () => {
    const document = readTurtle(
      `@base <${EX}one/> .
@prefix ex: <${EX}old/> .
@prefix ex: <${EX}> .
ex:a ex:p <b> , _:x , "t"@en-GB , 3 , "s" .
@base <${EX}two/> .
_:x ex:p <b> .`,
      base
    );
    expect(document.base).toEqual(EX + 'one/');
    expect(document.prefixes).toEqual([{ prefix: 'ex', iri: EX }]);
    expect(document.statements.map(([, , object]) => object)).toEqual([
      { iri: EX + 'one/b' },
      { blank: 'b1' },
      { text: 't', language: 'en-GB' },
      { text: '3', datatype: 'http://www.w3.org/2001/XMLSchema#integer' },
      { text: 's' },
      { iri: EX + 'two/b' },
    ]);
    expect(document.statements[5][0]).toEqual({ blank: 'b1' });
  });

  it('reads a relative IRI with the given base only in a file without one', () => {
    const [[subject]] = readTurtle('<a> <p> <b> .', base).statements;
    expect(subject).toEqual({ iri: base + 'a' });
    const [[own]] = readTurtle(
      `@base <${EX}> . <a> <p> <b> .`,
      base
    ).statements;
    expect(own).toEqual({ iri: EX + 'a' });
  });

  it('reads N-Triples', () => {
    const document = readTurtle(
      `<${EX}a> <${EX}p> <${EX}b> .\n<${EX}a> <${EX}q> "x\\ny" .\n`,
      base
    );
    expect(document.statements).toHaveLength(2);
    expect(document.statements[1][2]).toEqual({ text: 'x\ny' });
    expect(document.base).toBeNull();
  });

  it.each([
    ['a grammar fault', `<${EX}a> <${EX}p> 1 .\n\n<${EX}b> <${EX}p> .`, 3],
    ['a fault in a token', `<${EX}a> <${EX}p> 1 .\n<${EX}b> <${EX}p> "x .`, 2],
    [
      'a grammar fault before a token fault',
      `<a> <p> .\n<b> <p> 1 .\n<c> <p> "x .`,
      1,
    ],
    ['a quoted triple', `<a> <p> 1 .\n<< <a> <p> 1 >> <q> 2 .`, 2],
    ['an annotation', `<a> <p> 1 .\n\n<a> <p> 2 {| <q> 3 |} .`, 3],
    ['a version directive', `VERSION "1.2"\n<a> <p> 1 .`, 1],
    ['a base direction', `<a> <p> 1 .\n<a> <p> "x"@en--ltr .`, 2],
  ])('gives the line of %s', (_, text, line) => {
    expect(lineOfFault(text)).toEqual(['bad-turtle', line]);
  });

  it('reads relative IRIs for an empty diagram with the base of the file', () => {
    const document = readTurtleFor(
      emptyGraph(RDF),
      `@prefix : <${EX}ns#> . <#a> <p> :b .`
    );
    expect(document.statements[0][0]).toEqual({ iri: EX + 'ns#a' });
    expect(document.keepsBase).toBeUndefined();
  });
});

describe('the limit of statements (LLD 5.09, "Limits")', () => {
  // Repeated statements count too
  const many = (count) => `<${EX}a> <${EX}p> 1` + ', 1'.repeat(count - 1);
  const refused = expect.objectContaining({
    case: 'turtle-too-many-statements',
    values: { limit: 200000 },
  });

  it('reads exactly 200,000 statements, and counts anew each time', () => {
    expect(maxTurtleStatements).toBe(200000);
    const text = many(200000) + ' .';
    for (let i = 0; i < 2; i++) {
      expect(readTurtle(text, base).statements).toHaveLength(200000);
    }
  });

  it.each([
    ['one more statement', ' .'],
    ['one more and a grammar fault after them', ' .\n<a> <p> .'],
    ['one more and a fault in a token after them', ' .\n<a> <p> "x .'],
  ])('refuses %s', (_, end) => {
    expect(() => readTurtle(many(200001) + end, base)).toThrow(refused);
  });
});

// One named graph for each statement, the graph name also its subject, blank
// nodes used in more than one graph, and one statement in two graphs
const trig = `@prefix ex: <${EX}> .
ex:s1 { ex:s1 ex:name _:name ; ex:source _:source . }
ex:s2 { ex:s2 ex:name _:name ; ex:source _:source . ex:acme a ex:Entity . }
ex:s3 { ex:acme a ex:Entity . }
_:name ex:fullName "Acme Holdings"@en-GB .
_:source ex:type "register" .
`;

describe('TriG and N-Quads (FR-021(j), DES-061)', () => {
  it('reads the statements of all graphs, with one label for a blank node', () => {
    const document = readTurtle(trig, base);
    expect(document.format).toEqual('TriG');
    expect(document.prefixes).toEqual([{ prefix: 'ex', iri: EX }]);
    // A statement in two graphs is still there twice; planning counts it once
    expect(document.statements).toHaveLength(8);
    const objects = document.statements.map(([, , object]) => object);
    expect(objects[0]).toEqual(objects[2]);
    expect(objects[1]).toEqual(objects[3]);
    expect(objects[6]).toEqual({ text: 'Acme Holdings', language: 'en-GB' });
  });

  it.each([
    [
      'with and without graph names',
      'N-Quads',
      `<${EX}a> <${EX}p> <${EX}b> <${EX}g> .\n<${EX}a> <${EX}q> "x" .`,
    ],
    [
      'as N-Triples',
      'Turtle',
      `<${EX}a> <${EX}p> <${EX}b> .\n<${EX}a> <${EX}q> "x" .`,
    ],
    ['as Turtle', 'Turtle', `@prefix : <${EX}> .\n:a :p :b ; :q "x" .`],
  ])('reads lines %s as %s', (_, format, text) => {
    const document = readTurtle(text, base);
    expect(document.format).toEqual(format);
    expect(document.statements).toHaveLength(2);
    expect(document.statements[0][2]).toEqual({ iri: EX + 'b' });
  });

  const faultOf = (text, format) => {
    try {
      readTurtle(text, base, format);
    } catch (error) {
      return [error.case, error.values.format, error.values.line];
    }
    return 'no fault';
  };
  const lines = (...list) => list.join('\n');
  const prefix = `@prefix e: <${EX}> .`;
  const triple = `<${EX}a> <${EX}p> 1 .`;
  const quad = `<${EX}a> <${EX}p> <${EX}b> <${EX}g> .`;

  it.each([
    [
      'Turtle with prefixes',
      'Turtle',
      5,
      lines(prefix, '', 'e:a e:p 1 .', '', 'e:b e:p .'),
    ],
    [
      'a stray fourth term in prefixed names',
      'Turtle',
      4,
      lines(prefix, '', 'e:a e:p 1 .', 'e:a e:p "x" e:b .'),
    ],
    [
      'TriG after a correct graph',
      'TriG',
      9,
      lines(
        prefix,
        '',
        'e:g {',
        '  e:a e:p 1 .',
        '}',
        '',
        'e:h {',
        '  e:a e:p 2 .',
        '  e:b e:p . }'
      ),
    ],
    [
      'TriG in the line of its first graph',
      'TriG',
      3,
      lines(prefix, '', 'e:g { e:a e:p . }'),
    ],
    [
      'N-Quads',
      'N-Quads',
      6,
      lines(quad, quad, quad, quad, quad, `<${EX}a> <${EX}p> .`),
    ],
    [
      'N-Triples',
      'Turtle',
      6,
      lines(triple, triple, triple, triple, triple, `<${EX}a> <${EX}p> .`),
    ],
    [
      'RDF 1.2 inside a graph',
      'TriG',
      5,
      lines(
        prefix,
        '',
        'e:g {',
        '  e:a e:p 1 .',
        '  << e:a e:p 1 >> e:q 2 . }'
      ),
    ],
    [
      'RDF 1.2 in N-Quads',
      'N-Quads',
      2,
      lines(quad, `<<( <${EX}a> <${EX}p> 1 )>> <${EX}q> 2 .`),
    ],
  ])('gives the format and line of a fault: %s', (_, format, line, text) => {
    expect(faultOf(text)).toEqual(['bad-turtle', format, line]);
  });

  it('refuses a graph in a text that is to be read as Turtle', () => {
    expect(faultOf(trig, 'Turtle')).toEqual(['bad-turtle', 'Turtle', 2]);
  });

  it.each([
    [
      'TriG',
      `<${EX}g> { ` + `<${EX}a> <${EX}p> 1` + ', 1'.repeat(200000) + ' . }',
    ],
    ['N-Quads', `${quad}\n`.repeat(200001)],
  ])('refuses %s above the limit of statements', (_, text) => {
    expect(() => readTurtle(text, base)).toThrow(
      expect.objectContaining({ case: 'turtle-too-many-statements' })
    );
  });
});
