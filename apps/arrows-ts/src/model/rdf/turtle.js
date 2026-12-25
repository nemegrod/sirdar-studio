import { xsdString } from './literals';
import { builtInPrefixes } from './names';
import { diagramToStatements } from './statements';

const [rdfPrefix, , owlPrefix] = builtInPrefixes;
const typeIri = rdfPrefix.namespace + 'type';
const unionOf = owlPrefix.namespace + 'unionOf';
const first = rdfPrefix.namespace + 'first';
const rest = rdfPrefix.namespace + 'rest';
const nil = rdfPrefix.namespace + 'nil';

// Blank nodes nested deeper than this are written with a label
const maxDepth = 50;

// Stricter than Turtle, so that a local name never needs an escape
const simpleLocalName = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

const letterEscapes = {
  '\\': '\\\\',
  '"': '\\"',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
};

const writeText = (text) =>
  '"' +
  text
    .replace(/\p{Cs}/gu, '\uFFFD')
    .replace(
      /[\\"\p{Cc}]/gu,
      (character) =>
        letterEscapes[character] ||
        '\\u' +
          character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
    ) +
  '"';

// An IRI from hidden content can have characters that Turtle does not allow
const escapeIri = (iri) =>
  iri
    .replace(/\p{Cs}/gu, '\uFFFD')
    .replace(
      /[\u0000-\u0020<>"{}|^`\\]/g,
      (character) =>
        '\\u' +
        character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
    );

export const writeTurtle = (subjects, rdf) => {
  const base = { prefix: '', namespace: rdf.baseIri };
  const prefixes = [...builtInPrefixes, ...rdf.prefixes];
  const usedPrefixes = new Set();

  const writeIri = (iri) => {
    const entry = [base, ...prefixes].find(
      ({ namespace }) =>
        iri.startsWith(namespace) &&
        simpleLocalName.test(iri.substring(namespace.length))
    );
    if (!entry) {
      return `<${escapeIri(iri)}>`;
    }
    usedPrefixes.add(entry.prefix);
    return `${entry.prefix}:${iri.substring(entry.namespace.length)}`;
  };

  const writePredicate = (iri) => (iri === typeIri ? 'a' : writeIri(iri));

  const statementsOfBlank = new Map();
  const leadingTo = new Map();
  subjects.forEach(({ blank, statements }) => {
    if (blank !== undefined) {
      statementsOfBlank.set(blank, statements);
    }
    statements.forEach(({ object }) => {
      if (object.blank !== undefined) {
        leadingTo.set(object.blank, (leadingTo.get(object.blank) || 0) + 1);
      }
    });
  });

  // The blank nodes that are written with a label and a block of their own: here
  // those that not exactly one statement leads to
  const labelled = new Set(
    [...statementsOfBlank.keys(), ...leadingTo.keys()].filter(
      (blank) => leadingTo.get(blank) !== 1
    )
  );
  const written = new Set();
  const tooDeep = [];

  // The members of the list that starts at a blank node, or null if it is not a
  // well-formed list that can be written in place
  const notLists = new Set();
  const listMembers = (start) => {
    const cells = [];
    const members = [];
    let cell = start;
    while (cell !== nil) {
      cells.push(cell);
      const statements = statementsOfBlank.get(cell) || [];
      const member = statements.find(({ predicate }) => predicate === first);
      const next = statements.find(({ predicate }) => predicate === rest);
      if (
        labelled.has(cell) ||
        notLists.has(cell) ||
        statements.length !== 2 ||
        !member ||
        !next ||
        (next.object.blank === undefined && next.object.iri !== nil)
      ) {
        cells.forEach((other) => notLists.add(other));
        return null;
      }
      members.push(member.object);
      cell = next.object.blank ?? nil;
    }
    cells.forEach((other) => written.add(other));
    return members;
  };

  const writeBlank = (blank, depth) => {
    if (labelled.has(blank)) {
      return `_:${blank}`;
    }
    if (depth > maxDepth) {
      labelled.add(blank);
      tooDeep.push(blank);
      return `_:${blank}`;
    }
    const members = listMembers(blank);
    if (members) {
      return `( ${members
        .map((member) => writeObject(member, depth + 1))
        .join(' ')} )`;
    }
    written.add(blank);
    const statements = statementsOfBlank.get(blank);
    return statements
      ? `[ ${writeStatements(statements, ' ; ', depth + 1)} ]`
      : '[]';
  };

  const writeObject = (
    { iri, blank, literal, language, datatype, union, of },
    depth
  ) => {
    if (union) {
      const members = union.map(writeIri).join(' ');
      return `[ a ${writeIri(of)} ; ${writeIri(unionOf)} ( ${members} ) ]`;
    }
    if (blank !== undefined) {
      return writeBlank(blank, depth);
    }
    if (literal === undefined) {
      return writeIri(iri);
    }
    if (language) {
      return `${writeText(literal)}@${language}`;
    }
    return datatype && datatype !== xsdString
      ? `${writeText(literal)}^^${writeIri(datatype)}`
      : writeText(literal);
  };

  const writeStatements = (statements, separator, depth) => {
    const objectsByPredicate = new Map();
    statements.forEach(({ predicate, object }) => {
      if (!objectsByPredicate.has(predicate)) {
        objectsByPredicate.set(predicate, []);
      }
      objectsByPredicate.get(predicate).push(writeObject(object, depth));
    });
    return [...objectsByPredicate]
      .map(
        ([predicate, objects]) =>
          `${writePredicate(predicate)} ${objects.join(', ')}`
      )
      .join(separator);
  };

  const blocks = [];
  const writeBlock = (subject, statements) =>
    blocks.push(`${subject} ${writeStatements(statements, ' ;\n    ', 1)} .\n`);
  const writeBlankBlock = (blank) => {
    labelled.add(blank);
    written.add(blank);
    writeBlock(`_:${blank}`, statementsOfBlank.get(blank));
  };
  const writeTooDeep = () => {
    while (tooDeep.length > 0) {
      const blank = tooDeep.shift();
      if (statementsOfBlank.has(blank) && !written.has(blank)) {
        writeBlankBlock(blank);
      }
    }
  };

  subjects.forEach(({ iri, blank, statements }) => {
    if (blank === undefined) {
      writeBlock(writeIri(iri), statements);
    } else if (labelled.has(blank) && !written.has(blank)) {
      writeBlankBlock(blank);
    }
  });
  writeTooDeep();
  // What is left is part of a circle that nothing else leads to
  subjects.forEach(({ blank }) => {
    if (blank !== undefined && !written.has(blank)) {
      writeBlankBlock(blank);
      writeTooDeep();
    }
  });

  const declarations = [
    `@base <${rdf.baseIri}> .\n`,
    ...[base, ...prefixes.filter(({ prefix }) => usedPrefixes.has(prefix))].map(
      ({ prefix, namespace }) => `@prefix ${prefix}: <${namespace}> .\n`
    ),
  ].join('');
  return [declarations, ...blocks].join('\n');
};

export const turtleForDiagram = (graph, shown) => {
  const { subjects, warnings } = diagramToStatements(graph, shown);
  return { text: writeTurtle(subjects, graph.rdf), warnings };
};
