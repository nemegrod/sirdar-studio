// How the names a user writes become IRIs (LLD 5.06). Names are stored as
// written; the IRI is always worked out from them.

export const builtInPrefixes = [
  { prefix: 'rdf', namespace: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#' },
  { prefix: 'rdfs', namespace: 'http://www.w3.org/2000/01/rdf-schema#' },
  { prefix: 'owl', namespace: 'http://www.w3.org/2002/07/owl#' },
  { prefix: 'xsd', namespace: 'http://www.w3.org/2001/XMLSchema#' },
];

// The characters Turtle allows in a prefix (PN_CHARS_BASE and the digits 0-9)
const turtleCharacter =
  '[0-9A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF' +
  '\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF' +
  '\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}]';
const prefixLetter = `(?=${turtleCharacter})\\p{L}`;
const prefixCharacter = `(?:(?=${turtleCharacter})[\\p{L}\\p{Nd}]|[_-])`;
const prefixForm = new RegExp(
  `^${prefixLetter}(?:(?:${prefixCharacter}|\\.)*${prefixCharacter})?$`,
  'u'
);

const forbiddenInIri = /[\s\p{Cc}\p{Cs}<>"{}|^\\`]|%(?![0-9A-Fa-f]{2})/gu;

export const hasPrefixForm = (text) => prefixForm.test(text);

export const hasForbiddenIriCharacter = (text) =>
  text.search(forbiddenInIri) !== -1;

// TextEncoder turns a lone surrogate into the replacement character
const percentEncode = (character) =>
  Array.from(
    new TextEncoder().encode(character),
    (byte) => '%' + byte.toString(16).toUpperCase().padStart(2, '0')
  ).join('');

export const encodeLocal = (text) =>
  // Most names need no change, and a large file has very many
  /^[\w.-]*$/.test(text)
    ? text
    : text
        .normalize('NFC')
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^\p{L}\p{Nd}_.-]/gu, percentEncode);

// Lists of prefixes are never changed in place, so the result holds as long as
// the list. A file can declare many prefixes and use them in many names.
const cachedPrefixes = new WeakMap();

// The namespace of each prefix, and the first prefix of each namespace
const indexPrefixes = ({ prefixes }) => {
  if (!cachedPrefixes.has(prefixes)) {
    const namespaceOf = new Map();
    const prefixOf = new Map();
    [...builtInPrefixes, ...prefixes].forEach(({ prefix, namespace }) => {
      if (!namespaceOf.has(prefix)) {
        namespaceOf.set(prefix, namespace);
      }
      if (!prefixOf.has(namespace)) {
        prefixOf.set(namespace, prefix);
      }
    });
    cachedPrefixes.set(prefixes, { namespaceOf, prefixOf });
  }
  return cachedPrefixes.get(prefixes);
};

export const nameToIri = (name, rdf) => {
  const text = (name || '').trim();
  if (text === '') {
    return { iri: null, kind: 'empty', unknownPrefix: false };
  }

  if (/^(https?:\/\/|urn:)/.test(text)) {
    return {
      iri: text.replace(forbiddenInIri, percentEncode),
      kind: 'full',
      unknownPrefix: false,
    };
  }

  const colon = text.indexOf(':');
  const prefix = text.substring(0, colon);
  const rest = text.substring(colon + 1);
  const hasPrefix = colon > 0 && rest !== '';
  if (hasPrefix) {
    const namespace = indexPrefixes(rdf).namespaceOf.get(prefix);
    if (namespace !== undefined) {
      return {
        iri: namespace + encodeLocal(rest),
        kind: 'prefixed',
        unknownPrefix: false,
      };
    }
  }

  return {
    iri: rdf.baseIri + encodeLocal(text),
    kind: 'local',
    unknownPrefix: hasPrefix && hasPrefixForm(prefix),
  };
};

export const isReserved = (iri) =>
  !!iri && builtInPrefixes.some(({ namespace }) => iri.startsWith(namespace));

// The label of a property that the text declares: the first name as written that
// its IRI does not show. Earlier versions did the same for the caption of a node.
export const labelFor = (names, rdf) =>
  names
    .map((name) => (name || '').trim())
    .find((name) => {
      const { iri, kind } = nameToIri(name, rdf);
      return kind === 'local' && iri !== rdf.baseIri + name;
    });

// The shortest name that gives the IRI, or null if none does (LLD 5.09). The end
// of an IRI is never decoded, so the name always gives exactly this IRI. Every
// namespace ends in `/`, `#` or `:`, and a local name has none of these, so only
// one namespace can fit.
export const nameForIri = (iri, rdf) => {
  const end = Math.max(...['/', '#', ':'].map((mark) => iri.lastIndexOf(mark)));
  const namespace = iri.substring(0, end + 1);
  const rest = iri.substring(end + 1);
  const prefix = indexPrefixes(rdf).prefixOf.get(namespace);
  const names =
    rest !== '' && encodeLocal(rest) === rest
      ? [
          ...(namespace === rdf.baseIri ? [rest] : []),
          ...(prefix !== undefined ? [`${prefix}:${rest}`] : []),
        ]
      : [];
  return (
    [...names, iri].find((name) => nameToIri(name, rdf).iri === iri) ?? null
  );
};
