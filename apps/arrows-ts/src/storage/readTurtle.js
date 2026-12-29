import { DataFactory, Parser } from 'n3';
import { ImportRefusal } from '../model/rdf/notation';
import { xsdString } from '../model/rdf/literals';
import { baseForImport } from '../model/rdf/namespaces';
import { maxTurtleStatements } from '../model/rdf/turtleText';

// What n3 calls each format. Without one it reads all of them at once, and then
// accepts some faulty Turtle and drops a term of it.
const n3Formats = {
  Turtle: 'text/turtle',
  TriG: 'application/trig',
  'N-Quads': 'application/n-quads',
};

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
// That one can still come after a token of RDF 1.2, which is no fault to n3.
const firstFault = (error, text, options) => {
  try {
    parserFor(options).parse(text);
  } catch (firstError) {
    // The limit is passed before the first fault
    if (firstError instanceof ImportRefusal) {
      throw firstError;
    }
    return firstError.context?.line > error.context?.line ? error : firstError;
  }
  return error;
};

// One reading, in one format. Gives the document, or the refusal for the first
// fault and the type of the token there, if n3 gives one.
const readAs = (format, text, baseIri) => {
  const options = { format: n3Formats[format], baseIRI: baseIri };
  const prefixes = new Map();
  // n3 gives language tags in lower case; the case as written is kept
  const languages = new Map();
  const bases = [];
  let previousToken = null;

  const onToken = (token) => {
    const { type, value, line } = token;
    if (newerTokens.has(type)) {
      throw Object.assign(new Error('RDF 1.2'), { context: { line, token } });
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
    if (error instanceof ImportRefusal) {
      throw error;
    }
    const { context } = firstFault(error, text, options);
    return {
      refusal: new ImportRefusal('bad-turtle', { format, line: context?.line }),
      faultAt: context?.token?.type,
    };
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
  const document = {
    // The graph of a statement is not kept
    statements: quads.map(({ subject, predicate, object }) =>
      [subject, predicate, object].map(toTerm)
    ),
    prefixes: [...prefixes].map(([prefix, iri]) => ({ prefix, iri })),
    base: /^[a-z][a-z0-9+.-]*:/i.test(base) ? base : null,
    format,
  };
  return { document };
};

const documentOf = ({ document, refusal }) => {
  if (refusal) {
    throw refusal;
  }
  return document;
};

// Reads Turtle, N-Triples, TriG or N-Quads into plain data (LLD 5.09). A relative
// IRI in a text without a base gets `baseIri`. Any fault throws an ImportRefusal
// with its format and line. Without a `format` the text is read as Turtle first,
// and the place of the fault tells what else to try (DES-061).
export const readTurtle = (text, baseIri, format) => {
  const first = readAs(format ?? 'Turtle', text, baseIri);
  if (format || first.document) {
    return documentOf(first);
  }
  if (['{', 'GRAPH'].includes(first.faultAt)) {
    return documentOf(readAs('TriG', text, baseIri));
  }
  // RDF 1.2 is a fault in N-Quads too, but a later one could hide it there
  if (newerTokens.has(first.faultAt)) {
    return documentOf(first);
  }
  const nQuads = readAs('N-Quads', text, baseIri);
  return documentOf(
    nQuads.document || nQuads.refusal.values.line > first.refusal.values.line
      ? nQuads
      : first
  );
};

// Reads the text for an import into this diagram. An empty diagram can take its
// base IRI from the file. Relative IRIs then get that one at once, as they do when
// the same file is imported again.
export const readTurtleFor = (graph, text, format) => {
  const document = readTurtle(text, graph.rdf.baseIri, format);
  const baseIri = baseForImport(document, graph);
  if (baseIri === graph.rdf.baseIri) {
    return document;
  }
  const readAgain = readTurtle(text, baseIri, document.format);
  // The namespace of the file can itself be relative and move with the base
  return baseForImport(readAgain, graph) === baseIri
    ? readAgain
    : { ...document, keepsBase: true };
};
