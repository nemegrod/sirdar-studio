import { ASSETS, isTypeArrow, ONTOLOGY } from './layers';
import { isReserved, nameToIri } from './names';
import { nodeToIri } from './nodeNames';

export const subClassOf = 'rdfs:subClassOf';
export const axiomNames = [
  subClassOf,
  'owl:equivalentClass',
  'owl:disjointWith',
];
export const sameAsName = 'owl:sameAs';

export const arrowKind = (from, to) => {
  if (isTypeArrow(from, to)) {
    return 'type';
  }
  return from.layer === ONTOLOGY ? 'classes' : 'individuals';
};

// The arrows with their end nodes and kind. A type arrow gets the individual as
// `from`. An arrow without both nodes is left out.
export const resolveArrows = (graph) => {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  return graph.relationships.flatMap(({ id, fromId, toId, type }) => {
    const from = nodes.get(fromId);
    const to = nodes.get(toId);
    if (!from || !to) {
      return [];
    }
    const kind = arrowKind(from, to);
    const ends =
      kind === 'type' && to.layer === ASSETS
        ? { from: to, to: from }
        : { from, to };
    return [{ id, kind, name: (type || '').trim(), ...ends }];
  });
};

const add = (map, key, value) => {
  if (!map.has(key)) {
    map.set(key, new Set());
  }
  map.get(key).add(value);
};

// The IRIs of the classes of each individual, by the IRI of the individual
export const typesByIndividual = (arrows, rdf) => {
  const types = new Map();
  arrows
    .filter(({ kind }) => kind === 'type')
    .forEach(({ from, to }) =>
      add(types, nodeToIri(from, rdf), nodeToIri(to, rdf))
    );
  return types;
};

// The predicates on arrows of one kind that are neither empty nor reserved, by
// IRI: the names as written, and the IRIs of the nodes at both ends
export const collectPredicates = (arrows, kind, rdf) => {
  const predicates = new Map();
  arrows
    .filter((arrow) => arrow.kind === kind)
    .forEach(({ name, from, to }) => {
      const { iri } = nameToIri(name, rdf);
      if (iri === null || isReserved(iri)) {
        return;
      }
      if (!predicates.has(iri)) {
        predicates.set(iri, {
          iri,
          names: new Set(),
          domains: new Set(),
          ranges: new Set(),
        });
      }
      const predicate = predicates.get(iri);
      predicate.names.add(name);
      predicate.domains.add(nodeToIri(from, rdf));
      predicate.ranges.add(nodeToIri(to, rdf));
    });
  return predicates;
};

// The first name of each, in the order of the lists
export const sortedNames = (predicates) =>
  predicates
    .map(({ names }) => [...names][0])
    .sort((a, b) => a.localeCompare(b, 'en'));

const includesAny = (set, values = new Set()) =>
  [...values].some((value) => set.has(value));

export const predicateGroups = (graph, relationshipIds) => {
  const { rdf } = graph;
  const arrows = resolveArrows(graph);
  const first = relationshipIds
    .map((id) => arrows.find((arrow) => arrow.id === id))
    .find((arrow) => arrow);
  if (!first || first.kind === 'type') {
    return [];
  }

  const objectProperties = collectPredicates(arrows, 'classes', rdf);
  const properties = [...objectProperties.values()];
  let groups;
  if (first.kind === 'classes') {
    groups = [
      { title: 'Axioms', names: [...axiomNames] },
      { title: 'Object properties', names: sortedNames(properties) },
    ];
  } else {
    const types = typesByIndividual(arrows, rdf);
    const fromTypes = types.get(nodeToIri(first.from, rdf));
    const toTypes = types.get(nodeToIri(first.to, rdf));
    const matches = ({ domains, ranges }) =>
      includesAny(domains, fromTypes) && includesAny(ranges, toTypes);
    const used = [
      ...collectPredicates(arrows, 'individuals', rdf).values(),
    ].filter(({ iri }) => !objectProperties.has(iri));
    groups = [
      {
        title: 'Matching the types',
        names: sortedNames(properties.filter(matches)),
      },
      {
        title: 'Other object properties',
        names: sortedNames(properties.filter((property) => !matches(property))),
      },
      { title: 'Also used in this diagram', names: sortedNames(used) },
      { title: 'Identity', names: [sameAsName] },
    ];
  }
  return groups.filter(({ names }) => names.length > 0);
};

export const choosePredicate = (text, groups, rdf) => {
  const name = (text || '').trim();
  const { iri } = nameToIri(name, rdf);
  if (iri === null) {
    return {};
  }
  const listed = groups
    .flatMap(({ names }) => names)
    .find((listedName) => nameToIri(listedName, rdf).iri === iri);
  if (listed !== undefined) {
    return { name: listed };
  }
  return isReserved(iri) ? { refused: 'reserved' } : { name };
};

// The object properties of the diagram except the one with the IRI of `name`
export const otherObjectProperties = (graph, name) => {
  const { iri } = nameToIri(name, graph.rdf);
  const others = [
    ...collectPredicates(resolveArrows(graph), 'classes', graph.rdf).values(),
  ].filter((property) => property.iri !== iri);
  return others.length > 0
    ? [{ title: 'Object properties', names: sortedNames(others) }]
    : [];
};

// `rdf` is never changed in place, so the result holds as long as the object
const cachedSettings = new WeakMap();

const settingsByIri = (rdf) => {
  if (!cachedSettings.has(rdf)) {
    const entries = new Map();
    rdf.objectProperties.forEach((entry) => {
      const { iri } = nameToIri(entry.name, rdf);
      if (!entries.has(iri)) {
        entries.set(iri, []);
      }
      entries.get(iri).push(entry);
    });
    cachedSettings.set(rdf, entries);
  }
  return cachedSettings.get(rdf);
};

export const getPropertySettings = (graph, name) => {
  const { iri } = nameToIri(name, graph.rdf);
  const entries = (iri !== null && settingsByIri(graph.rdf).get(iri)) || [];
  const flag = (key) => entries.some((entry) => !!entry[key]);
  const reference = (key) =>
    entries.map((entry) => (entry[key] || '').trim()).find((text) => text) ||
    '';
  return {
    functional: flag('functional'),
    transitive: flag('transitive'),
    symmetric: flag('symmetric'),
    subPropertyOf: reference('subPropertyOf'),
    inverseOf: reference('inverseOf'),
  };
};
