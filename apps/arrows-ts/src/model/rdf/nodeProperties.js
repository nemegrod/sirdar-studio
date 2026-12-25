import { ONTOLOGY } from './layers';
import { isRepeatable, parseLiteral, splitText } from './literals';
import { builtInPrefixes, isReserved, nameForIri, nameToIri } from './names';
import { className, nodeToIri, panelIriText } from './nodeNames';
import {
  resolveArrows,
  sortedNames,
  subClassOf,
  typesByIndividual,
} from './predicates';
import { renameProperty } from '../properties';
import { inferredDatatypes } from './statements';

// What the panel, the import and a merge need to know about the properties of a
// node in RDF (LLD 5.13). Keys that differ only in spaces around them are the same
// property, so a property can stand several times on a node.

export const rdfsNames = ['rdfs:comment', 'rdfs:seeAlso', 'rdfs:isDefinedBy'];

const xsd = builtInPrefixes.find(({ prefix }) => prefix === 'xsd').namespace;

const iriOf = (name, rdf) => nameToIri(name, rdf).iri;

// The labels among the properties, or the comments, in the parts that the panel shows
export const textValues = (node, name, rdf) =>
  Object.entries(node.properties)
    .filter(([key]) => iriOf(key, rdf) === iriOf(name, rdf))
    .map(([key, value]) => ({ key, ...splitText(value, rdf) }));

// `seeAlso` and `isDefinedBy`, in that order and then that of the node
export const rdfsLinks = (node, rdf) => {
  const entries = Object.entries(node.properties);
  return rdfsNames
    .filter((name) => name !== 'rdfs:comment')
    .flatMap((name) =>
      entries
        .filter(([key]) => iriOf(key, rdf) === iriOf(name, rdf))
        .map(([key, value]) => ({ key, name, value }))
    );
};

export const ownProperties = (node, rdf) =>
  Object.entries(node.properties)
    .filter(([key]) => !isRepeatable(iriOf(key, rdf)))
    .map(([key, value]) => ({ key, value }));

export const freeKey = ({ properties }, name) => {
  let key = name;
  while (Object.hasOwn(properties, key)) {
    key += ' ';
  }
  return key;
};

// The node with a key renamed and every value kept. A key that another property
// has exactly gets spaces after it, which makes no difference to the property.
export const renameWithoutLoss = (node, oldKey, newKey) => {
  const { [oldKey]: renamed, ...properties } = node.properties;
  return renameProperty(node, oldKey, freeKey({ properties }, newKey));
};

// The properties of a node that remains, with those of one that goes away
export const mergeProperties = (properties, purged, rdf) =>
  Object.entries(purged).reduce((merged, [key, value]) => {
    const iri = iriOf(key, rdf);
    if (!isRepeatable(iri)) {
      return { ...merged, [key]: value };
    }
    const isThere = Object.entries(merged).some(
      ([other, otherValue]) => otherValue === value && iriOf(other, rdf) === iri
    );
    return isThere
      ? merged
      : { ...merged, [freeKey({ properties: merged }, key.trim())]: value };
  }, properties);

export const superclasses = (graph, classId) =>
  resolveArrows(graph)
    .filter(
      ({ kind, name, from, to }) =>
        kind === 'classes' &&
        from.id === classId &&
        to.id !== classId &&
        iriOf(name, graph.rdf) === iriOf(subClassOf, graph.rdf)
    )
    .map(({ id, to }) => ({ relationshipId: id, node: to }));

export const otherClasses = (graph, classId) => {
  const taken = new Set([
    classId,
    ...superclasses(graph, classId).map(({ node }) => node.id),
  ]);
  return graph.nodes
    .filter(({ id, layer }) => layer === ONTOLOGY && !taken.has(id))
    .map((node) => ({
      id: node.id,
      text: className(node, graph.rdf),
      detail: panelIriText(node, graph.rdf),
    }))
    .sort((a, b) => a.text.localeCompare(b.text, 'en'));
};

// The datatype properties of the diagram by IRI: the names as written, those on
// classes first, and the IRIs of the classes that have it
const collectDatatypeProperties = ({ nodes, rdf }) => {
  const properties = new Map();
  const isClass = ({ layer }) => layer === ONTOLOGY;
  [...nodes.filter(isClass), ...nodes.filter((node) => !isClass(node))].forEach(
    (node) =>
      Object.keys(node.properties).forEach((key) => {
        const iri = iriOf(key, rdf);
        if (iri === null || isReserved(iri)) {
          return;
        }
        if (!properties.has(iri)) {
          properties.set(iri, { iri, names: new Set(), classes: new Set() });
        }
        const property = properties.get(iri);
        property.names.add(key.trim());
        if (isClass(node)) {
          property.classes.add(nodeToIri(node, rdf));
        }
      })
  );
  return [...properties.values()];
};

const withoutEmpty = (groups) => groups.filter(({ names }) => names.length > 0);

export const propertyChoices = (graph, nodeId) => {
  const { rdf } = graph;
  const node = graph.nodes.find(({ id }) => id === nodeId);
  const own = new Set(
    Object.keys(node.properties).map((key) => iriOf(key, rdf))
  );
  const types =
    typesByIndividual(resolveArrows(graph), rdf).get(nodeToIri(node, rdf)) ??
    new Set();
  const isFromTypes = ({ classes }) =>
    [...classes].some((iri) => types.has(iri));
  const others = collectDatatypeProperties(graph).filter(
    ({ iri }) => !own.has(iri)
  );
  return withoutEmpty([
    {
      title: 'From its classes',
      names: sortedNames(others.filter(isFromTypes)),
    },
    {
      title: 'Others in this diagram',
      names: sortedNames(others.filter((property) => !isFromTypes(property))),
    },
    { title: 'rdfs', names: rdfsNames },
  ]);
};

// Where the type of a value on an individual comes from, the type, and the text
// that the user edits
export const valueType = (graph, node, key) => {
  const { rdf } = graph;
  const value = String(node.properties[key] ?? '');
  const range = inferredDatatypes(graph)(nodeToIri(node, rdf), iriOf(key, rdf));
  const { literal, language, datatype, datatypeName, isUnusable } =
    parseLiteral(value, rdf);
  if (language || isUnusable || (datatype && !datatype.startsWith(xsd))) {
    return { case: 'written', text: value };
  }
  if (datatype) {
    return {
      case: range ? 'own' : 'choose',
      type: datatypeName,
      text: literal,
    };
  }
  return range
    ? {
        case: 'ontology',
        // Without the base IRI, so that the name has its prefix
        type: nameForIri(range, { ...rdf, baseIri: '' }),
        text: value,
      }
    : { case: 'choose', text: value };
};

export const writeValue = (text, type) => (type ? `"${text}"^^${type}` : text);
