// Recognising Turtle before it is read (FR-021, LLD 5.09)

// All limits of an import (LLD 5.09). Exactly the number is allowed.
export const maxTurtleBytes = 2 * 1024 * 1024;
// Statements as they are read, repeated ones included
export const maxTurtleStatements = 200000;
// New arrows from domains and ranges; the rest is hidden content
export const maxPropertyArrows = 50000;
// Above any of these the user is asked before anything changes
export const askAboveNodes = 300;
export const askAboveArrows = 1000;

// A number as the texts write it, with a comma between thousands
export const numberText = (number) => number.toLocaleString('en-US');

// In UTF-8, where a character of a text takes one to three bytes
export const isTooLarge = (text) =>
  text.length > maxTurtleBytes ||
  (text.length * 3 > maxTurtleBytes &&
    new TextEncoder().encode(text).length > maxTurtleBytes);

// The text from the first line that is neither empty nor a comment
const withoutLeadingComments = (text) => {
  const emptyLine = /[^\S\r\n]*(?:#[^\r\n]*)?(?:\r\n|\r|\n)/y;
  let position = 0;
  while (emptyLine.test(text)) {
    position = emptyLine.lastIndex;
  }
  return text.substring(position).trimStart();
};

const declarations = [
  /^@(?:prefix|base)\b/,
  /^prefix\s+[^\s:<>"]*:\s*<[^\s<>]*>/i,
  /^base\s*<[^\s<>]*>/i,
];
const absoluteIri = /^<[a-z][a-z0-9+.-]*:[^\s<>]*>/i;

// `rdf` tells whether the open diagram is RDF. Only there is a start with an IRI
// taken for Turtle, so that a fault in N-Triples is reported.
export const startsAsTurtle = (text, { fileName = '', rdf }) => {
  if (/\.(?:ttl|nt)$/i.test(fileName || '')) {
    return true;
  }
  const start = withoutLeadingComments(text);
  return (
    declarations.some((declaration) => declaration.test(start)) ||
    (!!rdf && absoluteIri.test(start))
  );
};
