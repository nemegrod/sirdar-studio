import { DataFactory, Parser } from 'n3';
import { ImportRefusal } from '../model/rdf/notation';
import { xsdString } from '../model/rdf/literals';
import { baseForImport } from '../model/rdf/namespaces';
import { maxTurtleStatements } from '../model/rdf/turtleText';

// The tokens of RDF 1.2, which n3 also reads. The app can neither keep nor write
// what they say.
const newerTokens = new Set([
  '<<',
  '<<(',
  '{|',
  '~',
  'dircode',
  'VERSION',
  '@version',
]);

const refusalAt = (line) => new ImportRefusal('bad-turtle', { line });

// A factory that stops the reading at the first statement above the limit. A
// callback for each statement would make the parser asynchronous.
const countingFactory = () => {
  let count = 0;
  return {
    ...DataFactory,
    quad: (...terms) => {
      count += 1;
      if (count > maxTurtleStatements) {
        throw new ImportRefusal('turtle-too-many-statements', {
          limit: maxTurtleStatements,
        });
      }
      return DataFactory.quad(...terms);
    },
  };
};

// Each reading counts from the start
const parserFor = (options) =>
  new Parser({ ...options, factory: countingFactory() });

// n3 looks for faults in tokens in the whole text before it looks at the
// grammar. Without callbacks it does both at once and so finds the first fault.
const firstFaultLine = (error, text, options) => {
  try {
    parserFor(options).parse(text);
  } catch (firstError) {
    // The limit is passed before the first fault
    if (firstError instanceof ImportRefusal) {
      throw firstError;
    }
    return firstError.context?.line;
  }
  return error.context?.line;
};

// Reads Turtle or N-Triples into plain data (LLD 5.09). A relative IRI in a text
// without a base gets `baseIri`. Any fault throws an ImportRefusal with its line.
export const readTurtle = (text, baseIri) => {
  const options = { format: 'text/turtle', baseIRI: baseIri };
  const prefixes = new Map();
  // n3 gives language tags in lower case; the case as written is kept
  const languages = new Map();
  const bases = [];
  let previousToken = null;

  const onToken = (token) => {
    const { type, value, line } = token;
    if (newerTokens.has(type)) {
      throw refusalAt(line);
    }
    if (type === 'langcode' && !languages.has(value.toLowerCase())) {
      languages.set(value.toLowerCase(), value);
    }
    if (type === 'IRI' && ['@base', 'BASE'].includes(previousToken)) {
      bases.push(value);
    }
    previousToken = type;
  };

  let quads;
  try {
    quads = parserFor(options).parse(text, {
      onToken,
      onPrefix: (prefix, { value }) => prefixes.set(prefix, value),
    });
  } catch (error) {
    throw error instanceof ImportRefusal
      ? error
      : refusalAt(firstFaultLine(error, text, options));
  }

  const labels = new Map();
  const toLabel = (blank) => {
    if (!labels.has(blank)) {
      labels.set(blank, 'b' + (labels.size + 1));
    }
    return labels.get(blank);
  };
  const toTerm = (term) => {
    switch (term.termType) {
      case 'BlankNode':
        return { blank: toLabel(term.value) };
      case 'Literal': {
        const { value, language } = term;
        if (language) {
          return { text: value, language: languages.get(language) ?? language };
        }
        const datatype = term.datatype.value;
        return datatype === xsdString
          ? { text: value }
          : { text: value, datatype };
      }
      default:
        return { iri: term.value };
    }
  };

  const [base = ''] = bases;
  return {
    statements: quads.map(({ subject, predicate, object }) =>
      [subject, predicate, object].map(toTerm)
    ),
    prefixes: [...prefixes].map(([prefix, iri]) => ({ prefix, iri })),
    base: /^[a-z][a-z0-9+.-]*:/i.test(base) ? base : null,
  };
};

// Reads the text for an import into this diagram. An empty diagram can take its
// base IRI from the file. Relative IRIs then get that one at once, as they do when
// the same file is imported again.
export const readTurtleFor = (graph, text) => {
  const document = readTurtle(text, graph.rdf.baseIri);
  const baseIri = baseForImport(document, graph);
  if (baseIri === graph.rdf.baseIri) {
    return document;
  }
  const readAgain = readTurtle(text, baseIri);
  // The namespace of the file can itself be relative and move with the base
  return baseForImport(readAgain, graph) === baseIri
    ? readAgain
    : { ...document, keepsBase: true };
};
