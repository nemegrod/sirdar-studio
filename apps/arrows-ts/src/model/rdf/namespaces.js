import { usedEntries } from './domainRange';
import { ONTOLOGY } from './layers';
import { isLinkKey, isTextKey, parseLiteral } from './literals';
import {
  builtInPrefixes,
  hasForbiddenIriCharacter,
  hasPrefixForm,
  nameToIri,
} from './names';
import { isEmptyDiagram, nodeName } from './nodeNames';
import { collectPredicates, resolveArrows } from './predicates';

// These start a full IRI and can therefore not be prefixes
const keptPrefixes = ['http', 'https', 'urn'];

export const validateNamespace = (text) =>
  typeof text === 'string' &&
  /^[A-Za-z][A-Za-z0-9+.-]*:.+[/#:]$/.test(text) &&
  !hasForbiddenIriCharacter(text)
    ? null
    : 'not-absolute';

export const validatePrefix = (prefix, rdf, oldPrefix) => {
  if (typeof prefix !== 'string' || !hasPrefixForm(prefix)) {
    return 'syntax';
  }
  if (keptPrefixes.includes(prefix)) {
    return 'kept';
  }
  const exists =
    builtInPrefixes.some((entry) => entry.prefix === prefix) ||
    (prefix !== oldPrefix &&
      rdf.prefixes.some((entry) => entry.prefix === prefix));
  return exists ? 'exists' : null;
};

// The names in a diagram, with these settings and separate statements
const collectNames = (graph, objectProperties, domainRange) => {
  const { rdf } = graph;
  return [
    ...graph.nodes.flatMap((node) => [
      nodeName(node, rdf),
      ...Object.entries(node.properties).flatMap(([key, value]) => {
        const { iri } = nameToIri(key, rdf);
        const isName =
          isLinkKey(iri) || (node.layer === ONTOLOGY && !isTextKey(iri));
        return [
          key,
          parseLiteral(value, rdf).datatypeName,
          ...(isName ? [String(value ?? '')] : []),
        ];
      }),
    ]),
    ...graph.relationships.map(({ type }) => type),
    ...(rdf.hidden || [])
      .flat()
      .flatMap(({ name, datatype }) => [name, datatype?.name]),
    ...domainRange.flatMap(({ property, statements }) => [
      property,
      ...statements.flat().map(({ name }) => name),
    ]),
    // The name of an entry counts too: without it the settings would be lost
    ...objectProperties.flatMap(({ name, subPropertyOf, inverseOf }) => [
      name,
      subPropertyOf,
      inverseOf,
    ]),
  ];
};

const prefixOfName = (name) => name.trim().split(':', 1)[0];

const collectUsedPrefixes = (graph) => {
  const { rdf } = graph;
  const drawn = collectPredicates(resolveArrows(graph), 'classes', rdf);
  const classKeys = new Set(
    graph.nodes
      .filter(({ layer }) => layer === ONTOLOGY)
      .flatMap(({ properties }) => Object.keys(properties))
      .map((key) => nameToIri(key, rdf).iri)
  );
  const names = collectNames(
    graph,
    rdf.objectProperties.filter(({ name }) => {
      const { iri } = nameToIri(name, rdf);
      return drawn.has(iri) || classKeys.has(iri);
    }),
    usedEntries(graph)
  );
  return new Set(
    names
      .filter((name) => nameToIri(name, rdf).kind === 'prefixed')
      .map(prefixOfName)
  );
};

// The panel asks for every prefix at each letter typed there. Graphs are never
// changed in place, so the result holds as long as the graph.
const cachedPrefixes = new WeakMap();

export const prefixInUse = (prefix, graph) => {
  if (!cachedPrefixes.has(graph)) {
    cachedPrefixes.set(graph, collectUsedPrefixes(graph));
  }
  return cachedPrefixes.get(graph).has(prefix);
};

// The base IRI after an import of Turtle. Only an empty diagram takes that of the
// file, unless the document says that the diagram keeps its own (`keepsBase`).
export const baseForImport = (document, graph) => {
  const empty = document.prefixes.find(({ prefix }) => prefix === '');
  const fileBase = empty ? empty.iri : document.base;
  return !document.keepsBase &&
    isEmptyDiagram(graph) &&
    fileBase &&
    validateNamespace(fileBase) === null
    ? fileBase
    : graph.rdf.baseIri;
};

// The base IRI and prefixes after an import of Turtle (LLD 5.09): `rdf` with
// those of the file, and the prefixes of the file whose namespace has another
// name in the diagram. The IRI of a name in `graph` does not change, so a prefix
// that such a name uses without a namespace counts as taken.
export const mergeFilePrefixes = (rdf, document, graph) => {
  const isValid = (namespace) => validateNamespace(namespace) === null;
  const baseIri = baseForImport(document, graph);

  const prefixes = [...rdf.prefixes];
  const prefixOf = new Map();
  const taken = new Set(
    collectNames(graph, rdf.objectProperties, rdf.domainRange || [])
      .filter((name) => nameToIri(name, rdf).unknownPrefix)
      .map(prefixOfName)
  );
  const take = ({ prefix, namespace }) => {
    taken.add(prefix);
    if (!prefixOf.has(namespace)) {
      prefixOf.set(namespace, prefix);
    }
  };
  [...builtInPrefixes, ...prefixes].forEach(take);

  const firstFree = (start, first) => {
    let number = first;
    while (taken.has(start + number)) {
      number++;
    }
    return start + number;
  };

  const renamedPrefixes = [];
  document.prefixes.forEach(({ prefix, iri: namespace }) => {
    const isPossible =
      prefix === '' ||
      !['syntax', 'kept'].includes(validatePrefix(prefix, { prefixes: [] }));
    if (namespace === baseIri || !isPossible || !isValid(namespace)) {
      return;
    }
    if (!prefixOf.has(namespace)) {
      let name = prefix;
      if (prefix === '') {
        name = firstFree('ns', 1);
      } else if (taken.has(prefix)) {
        name = firstFree(prefix, 2);
      }
      prefixes.push({ prefix: name, namespace });
      take({ prefix: name, namespace });
    }
    const name = prefixOf.get(namespace);
    if (name !== prefix) {
      renamedPrefixes.push({ prefix, name });
    }
  });

  return { rdf: { ...rdf, baseIri, prefixes }, renamedPrefixes };
};
