import { builtInPrefixes, nameToIri } from './names';

const [rdfPrefix, rdfsPrefix, , xsdPrefix] = builtInPrefixes;
const langString = rdfPrefix.namespace + 'langString';

export const xsdString = xsdPrefix.namespace + 'string';
export const rdfsLabel = rdfsPrefix.namespace + 'label';
const rdfsComment = rdfsPrefix.namespace + 'comment';
const linkKeys = ['seeAlso', 'isDefinedBy'].map(
  (name) => rdfsPrefix.namespace + name
);

// The keys whose values are texts, for classes and individuals alike
export const isTextKey = (iri) => iri === rdfsLabel || iri === rdfsComment;

// The keys whose values are names of something, and give an IRI (LLD 5.13)
export const isLinkKey = (iri) => linkKeys.includes(iri);

// The keys that a node can have several times
export const isRepeatable = (iri) => isTextKey(iri) || isLinkKey(iri);

// The types that the panel offers (UX-I10)
export const xsdTypes = [
  'xsd:anyURI',
  'xsd:base64Binary',
  'xsd:boolean',
  'xsd:byte',
  'xsd:date',
  'xsd:dateTime',
  'xsd:dateTimeStamp',
  'xsd:dayTimeDuration',
  'xsd:decimal',
  'xsd:double',
  'xsd:duration',
  'xsd:float',
  'xsd:gDay',
  'xsd:gMonth',
  'xsd:gMonthDay',
  'xsd:gYear',
  'xsd:gYearMonth',
  'xsd:hexBinary',
  'xsd:int',
  'xsd:integer',
  'xsd:language',
  'xsd:long',
  'xsd:Name',
  'xsd:NCName',
  'xsd:negativeInteger',
  'xsd:NMTOKEN',
  'xsd:nonNegativeInteger',
  'xsd:nonPositiveInteger',
  'xsd:normalizedString',
  'xsd:positiveInteger',
  'xsd:short',
  'xsd:string',
  'xsd:time',
  'xsd:token',
  'xsd:unsignedByte',
  'xsd:unsignedInt',
  'xsd:unsignedLong',
  'xsd:unsignedShort',
  'xsd:yearMonthDuration',
];

// Turtle allows only letters in the first part of a language tag
const languageTag = '[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*';
const isTag = new RegExp(`^${languageTag}$`);
const withLanguage = new RegExp(`^"([^]*)"@(${languageTag})$`);

export const isLanguageTag = (text) =>
  typeof text === 'string' && isTag.test(text);

// `"text"^^name` as [text, name], or null for anything else. The name is what is
// after the last `"^^` that has something after it, and has no white space. A
// pattern would try every `"^^` in the text to its end.
const splitDatatype = (value) => {
  const end = value.length > 4 ? value.lastIndexOf('"^^', value.length - 4) : 0;
  const name = value.substring(end + 3);
  return value.startsWith('"') && end > 0 && !/\s/.test(name)
    ? [value.substring(1, end), name]
    : null;
};

// Splits a property value into its text and what the user wrote after it (LLD
// 5.07). A value in neither form is taken whole and has no language or datatype.
// A value whose datatype cannot be used is also taken whole, as xsd:string.
// `datatypeName` is the name as written in both cases.
export const parseLiteral = (value, rdf) => {
  const text = String(value ?? '');

  const languageMatch = withLanguage.exec(text);
  if (languageMatch) {
    return { literal: languageMatch[1], language: languageMatch[2] };
  }

  const typed = splitDatatype(text);
  if (typed) {
    const [literal, datatypeName] = typed;
    const { iri, kind } = nameToIri(datatypeName, rdf);
    return kind !== 'local' && iri !== langString
      ? { literal, datatype: iri, datatypeName }
      : { literal: text, datatype: xsdString, datatypeName, isUnusable: true };
  }

  return { literal: text };
};

// The two fields of a label or comment in the panel (LLD 5.13). `joinText` of what
// `splitText` gives is the stored value, so showing a value never alters it.
export const splitText = (value, rdf) => {
  const { literal, language } = parseLiteral(value, rdf);
  return language
    ? { text: literal, language }
    : { text: String(value ?? ''), language: '' };
};

export const joinText = (text, language) =>
  language ? `"${text}"@${language}` : text;

// The IRI of the datatype that a class property has as its value, or null
export const rangeOf = (value, rdf) => {
  const { iri } = nameToIri(String(value ?? ''), rdf);
  return iri?.startsWith(xsdPrefix.namespace) && iri !== xsdPrefix.namespace
    ? iri
    : null;
};
