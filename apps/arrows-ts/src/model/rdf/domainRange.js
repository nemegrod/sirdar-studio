import { ONTOLOGY } from './layers';
import { isTextKey, rangeOf } from './literals';
import { isReserved, nameToIri } from './names';
import { nodeItem, nodeToIri } from './nodeNames';
import { resolveArrows } from './predicates';
import { toPlainStatements, withContent } from './hidden';
import { readSide, readUnions } from './sides';
import { termForIri, termToIri, termToText } from './terms';

// Imported domain and range statements, which stay separate (LLD 5.10). The stored
// ones can name classes that are not drawn at the moment, so that a name that is
// typed back gives the same export. They are limited to what is drawn when they
// are used, and only a deletion or a merge takes classes out of them.

const rdfsRange = nameToIri('rdfs:range', { baseIri: '', prefixes: [] }).iri;

const sideKey = (propertyIri, side) => `${side} ${propertyIri}`;

// The keys of the classes that are datatype properties
const collectClassKeys = ({ nodes, rdf }) =>
  nodes
    .filter(({ layer }) => layer === ONTOLOGY)
    .flatMap((node) =>
      Object.entries(node.properties).map(([key, value]) => ({
        node,
        name: key.trim(),
        value: String(value ?? '').trim(),
        iri: nameToIri(key, rdf).iri,
        range: rangeOf(value, rdf),
      }))
    )
    .filter(({ iri }) => iri !== null && !isReserved(iri) && !isTextKey(iri));

// Graphs are never changed in place, so the result holds as long as the graph
const cachedSides = new WeakMap();

// `sides`: for each property and side a Map from the IRI of each class or datatype
// that the arrows and keys of the property show there to its term. `names`: the
// first name that each of these properties is drawn with, by IRI.
const collectSides = (graph) => {
  if (!cachedSides.has(graph)) {
    const { rdf } = graph;
    const sides = new Map();
    const names = new Map();
    const addName = (iri, name) => {
      if (!names.has(iri)) {
        names.set(iri, name.trim());
      }
    };
    const add = (propertyIri, side, iri, term) => {
      const key = sideKey(propertyIri, side);
      if (!sides.has(key)) {
        sides.set(key, new Map());
      }
      if (!sides.get(key).has(iri)) {
        sides.get(key).set(iri, term);
      }
    };
    resolveArrows(graph)
      .filter(({ kind }) => kind === 'classes')
      .forEach(({ name, from, to }) => {
        const { iri } = nameToIri(name, rdf);
        if (iri !== null && !isReserved(iri)) {
          addName(iri, name);
          add(iri, 'domain', nodeToIri(from, rdf), { node: from.id });
          add(iri, 'range', nodeToIri(to, rdf), { node: to.id });
        }
      });
    collectClassKeys(graph).forEach(({ node, name, iri, value, range }) => {
      addName(iri, name);
      add(iri, 'domain', nodeToIri(node, rdf), { node: node.id });
      if (range) {
        add(iri, 'range', range, { name: value });
      }
    });
    cachedSides.set(graph, { sides, names });
  }
  return cachedSides.get(graph);
};

const uniqueBy = (values, keyOf) => {
  const keys = new Set();
  return values.filter((value) => {
    const key = keyOf(value);
    return !keys.has(key) && keys.add(key);
  });
};

const setKey = (keys) => JSON.stringify([...keys].sort());

const cachedEntries = new WeakMap();

const entriesFor = (graph, propertyIri, side) => {
  if (!cachedEntries.has(graph)) {
    const entries = new Map();
    (graph.rdf.domainRange || []).forEach((entry) => {
      const { iri } = nameToIri(entry.property, graph.rdf);
      const key = sideKey(iri, entry.side);
      if (!entries.has(key)) {
        entries.set(key, []);
      }
      entries.get(key).push(entry);
    });
    cachedEntries.set(graph, entries);
  }
  return cachedEntries.get(graph).get(sideKey(propertyIri, side)) || [];
};

// The IRIs that the property shows on one side, with their terms
const shownOn = (graph, propertyIri, side) =>
  collectSides(graph).sides.get(sideKey(propertyIri, side)) || new Map();

const drawnName = (graph, propertyIri) =>
  collectSides(graph).names.get(propertyIri);

const toMembers = (statement, graph) =>
  uniqueBy(
    statement.map((term) => ({ iri: termToIri(term, graph), term })),
    ({ iri }) => iri
  );

const storedStatements = (graph, propertyIri, side) =>
  entriesFor(graph, propertyIri, side).flatMap(({ statements }) =>
    statements.map((statement) => toMembers(statement, graph))
  );

const irisKey = (members) => setKey(members.map(({ iri }) => iri));

// The statements of a property for one side as {stored, used}, each a list of
// {iri, term}: `stored` as it was imported, and `used` what is drawn of it. The
// first one also gets what is drawn and named by no stored statement. If nothing
// stored is drawn, that is a statement of its own, which was not imported.
export const statementsInUse = (graph, propertyIri, side) => {
  const shown = shownOn(graph, propertyIri, side);
  const stored = storedStatements(graph, propertyIri, side);
  const named = new Set(stored.flat().map(({ iri }) => iri));
  const unnamed = [...shown]
    .filter(([iri]) => !named.has(iri))
    .map(([iri, term]) => ({ iri, term }));

  const [first, ...others] = stored
    .map((members) => ({
      stored: members,
      used: members.filter(({ iri }) => shown.has(iri)),
    }))
    .filter(({ used }) => used.length > 0);
  if (first) {
    return [{ ...first, used: [...first.used, ...unnamed] }, ...others];
  }
  return unnamed.length > 0 ? [{ stored: [], used: unnamed }] : [];
};

const cachedStatements = new WeakMap();

// The statements as they are exported, each once
export const domainRangeStatements = (graph, propertyIri, side) => {
  if (!cachedStatements.has(graph)) {
    cachedStatements.set(graph, new Map());
  }
  const statements = cachedStatements.get(graph);
  const key = sideKey(propertyIri, side);
  if (!statements.has(key)) {
    statements.set(
      key,
      uniqueBy(
        statementsInUse(graph, propertyIri, side).map(({ used }) => used),
        irisKey
      )
    );
  }
  return statements.get(key);
};

// What the diagram says about a property for one side, for asking many times.
// `states(iris)`: it already says that the domain or range is these IRIs, in a
// stored statement or in one that is exported. `stores(iris)`: a stored one says
// so. `shows(iris)`: they are all drawn.
export const readDomainRange = (graph, propertyIri, side) => {
  const stored = new Set(
    storedStatements(graph, propertyIri, side).map(irisKey)
  );
  const exported = new Set(
    domainRangeStatements(graph, propertyIri, side).map(irisKey)
  );
  const shown = shownOn(graph, propertyIri, side);
  return {
    states: (iris) => {
      const key = setKey(iris);
      return stored.has(key) || exported.has(key);
    },
    stores: (iris) => stored.has(setKey(iris)),
    shows: (iris) => iris.every((iri) => shown.has(iri)),
  };
};

export const statesDomainRange = (graph, propertyIri, side, iris) =>
  readDomainRange(graph, propertyIri, side).states(iris);

// The entry after an import, with the earlier ones that it replaces, or null if
// the diagram already states everything
const addedEntry = (graph, property, side, statements, before) => {
  const { iri: propertyIri } = nameToIri(property, graph.rdf);
  const earlier = entriesFor(graph, propertyIri, side);
  // The stored terms are kept as they are, since two that have the same IRI now
  // can differ again when a name is typed back
  const storedTerms = earlier.flatMap((entry) => entry.statements);
  const stored = storedTerms.map((statement) => toMembers(statement, graph));
  const storedKeys = new Set(stored.map(irisKey));
  const isStored = (members) => storedKeys.has(irisKey(members));
  const toTerms = (members) => members.map(({ term }) => term);

  const withStatements = (allStatements) => ({
    earlier,
    entry: {
      property: earlier[0]?.property ?? property,
      side,
      statements: allStatements,
    },
  });

  const shownBefore = shownOn(before, propertyIri, side);
  if (shownBefore.size === 0) {
    const added = statements.filter(
      (statement) => !isStored(toMembers(statement, graph))
    );
    return added.length === 0
      ? null
      : withStatements([...storedTerms, ...added]);
  }

  const shown = shownOn(graph, propertyIri, side);
  const said = readDomainRange(before, propertyIri, side);
  const isStated = (members) =>
    isStored(members) || said.states(members.map(({ iri }) => iri));
  const added = uniqueBy(
    statements
      .map((statement) => toMembers(statement, graph))
      .map((given) => ({
        given,
        limited: given.filter(({ iri }) => shown.has(iri)),
      }))
      .filter(
        ({ given, limited }) =>
          limited.length > 0 && !isStated(given) && !isStated(limited)
      )
      .map(({ limited }) => limited),
    irisKey
  );
  if (added.length === 0) {
    return null;
  }

  // What the diagram said before stays: a drawn class that an added statement
  // names is still in the union with the first statement
  const named = new Set(stored.flat().map(({ iri }) => iri));
  const drawnAndAdded = uniqueBy(added.flat(), ({ iri }) => iri)
    .filter(({ iri }) => shownBefore.has(iri) && !named.has(iri))
    .map(({ iri }) => shownBefore.get(iri));
  const first = stored.findIndex((members) =>
    members.some(({ iri }) => shownBefore.has(iri))
  );
  const kept =
    first !== -1
      ? storedTerms.map((terms, i) =>
          i === first ? [...terms, ...drawnAndAdded] : terms
        )
      : [
          ...storedTerms,
          ...statementsInUse(before, propertyIri, side).map(({ used }) =>
            toTerms(used)
          ),
        ];
  return withStatements([...kept, ...added.map(toTerms)]);
};

// Adds the imported statements of many properties and returns the new `rdf`, or
// the same one if the diagram already states them. `additions` is a list of
// {property, side, statements} with at most one for each property and side.
// `graph` has the imported nodes and arrows, and `before` is the diagram before
// the import.
export const addDomainRanges = (graph, additions, before) => {
  const added = additions.flatMap(
    ({ property, side, statements }) =>
      addedEntry(graph, property, side, statements, before) || []
  );
  if (added.length === 0) {
    return graph.rdf;
  }
  const replaced = new Set(added.flatMap(({ earlier }) => earlier));
  return withContent(graph.rdf, {
    ...graph.rdf,
    domainRange: [
      ...(graph.rdf.domainRange || []).filter((entry) => !replaced.has(entry)),
      ...added.map(({ entry }) => entry),
    ],
  });
};

export const addDomainRange = (graph, property, side, statements, before) =>
  addDomainRanges(graph, [{ property, side, statements }], before);

// Takes the classes that a deletion or a merge has removed out of the stored
// statements (FR-023(d)). A class that was not shown before either stays, since
// its name can be typed back. `after` has the node terms of the new diagram. Two
// nodes with the same name count as different here, since that can last only
// while a name is typed.
export const withoutDeleted = (before, after) => {
  const { rdf } = after;
  if (!rdf.domainRange) {
    return after;
  }

  const identity = (term) =>
    term.node === undefined
      ? JSON.stringify([termToIri(term, after)])
      : JSON.stringify({ node: term.node });
  let changed = false;
  const domainRange = rdf.domainRange.flatMap((entry) => {
    const { iri: propertyIri } = nameToIri(entry.property, rdf);
    const shownBefore = shownOn(before, propertyIri, entry.side);
    const shownAfter = shownOn(after, propertyIri, entry.side);
    const statements = uniqueBy(
      entry.statements
        .map((statement) =>
          uniqueBy(statement, identity).filter((term) => {
            const iri = termToIri(term, after);
            return shownAfter.has(iri) || !shownBefore.has(iri);
          })
        )
        .filter((statement) => statement.length > 0),
      (statement) => setKey(statement.map(identity))
    );
    const isSame =
      statements.length === entry.statements.length &&
      statements.every(
        (statement, i) => statement.length === entry.statements[i].length
      );
    if (isSame) {
      return [entry];
    }
    changed = true;
    return statements.length > 0 ? [{ ...entry, statements }] : [];
  });
  return changed
    ? { ...after, rdf: withContent(rdf, { ...rdf, domainRange }) }
    : after;
};

const isUsed = (graph, { property, side }) =>
  domainRangeStatements(graph, nameToIri(property, graph.rdf).iri, side)
    .length > 0;

// The entries whose property is drawn on their side
export const usedEntries = (graph) =>
  (graph.rdf.domainRange || []).filter((entry) => isUsed(graph, entry));

// A copy without the entries that none of its arrows and keys use
export const withUsedEntries = (graph) => {
  const { rdf } = graph;
  const domainRange = usedEntries(graph);
  return domainRange.length === (rdf.domainRange || []).length
    ? graph
    : { ...graph, rdf: withContent(rdf, { ...rdf, domainRange }) };
};

// The domains and ranges in hidden content, as lists of IRIs by property and side
const hiddenSides = (graph) => {
  const found = new Map();
  const hidden = toPlainStatements(graph, graph.rdf.hidden || []);
  const unions = readUnions(hidden);
  hidden.forEach((statement) => {
    const given = readSide(statement, unions);
    if (given) {
      const { property, side, iris } = given;
      const key = sideKey(property, side);
      if (!found.has(key)) {
        found.set(key, { property, side, statements: [] });
      }
      found.get(key).statements.push(iris);
    }
  });
  return found;
};

// The warnings of FR-023(g), in the form of `warningText`
export const disagreements = (graph) => {
  const { rdf } = graph;
  const fromHidden = hiddenSides(graph);
  const classKeys = new Map();
  (fromHidden.size > 0 ? collectClassKeys(graph) : []).forEach((key) => {
    if (!classKeys.has(key.iri)) {
      classKeys.set(key.iri, []);
    }
    classKeys.get(key.iri).push(key);
  });

  const separate = uniqueBy(
    [
      ...(rdf.domainRange || []).map(({ property, side }) => ({
        iri: nameToIri(property, rdf).iri,
        name: property,
        side,
      })),
      ...[...fromHidden.values()].map(({ property, side }) => ({
        iri: property,
        side,
      })),
    ],
    ({ iri, side }) => sideKey(iri, side)
  ).flatMap(({ iri, name, side }) => {
    const drawn = domainRangeStatements(graph, iri, side);
    if (drawn.length === 0) {
      return [];
    }
    // A hidden range of a key on a class has a warning of its own
    const others =
      side === 'range' && classKeys.has(iri)
        ? []
        : fromHidden.get(sideKey(iri, side))?.statements || [];
    const statements = uniqueBy(
      [
        ...drawn,
        ...others.map((iris) =>
          iris.map((other) => ({ iri: other, term: termForIri(other, graph) }))
        ),
      ],
      irisKey
    );
    return statements.length < 2
      ? []
      : [
          {
            case: side === 'domain' ? 'several-domains' : 'several-ranges',
            items: [],
            property: name ?? drawnName(graph, iri),
            statements: statements.map((statement) =>
              statement.map(({ term }) => termToText(term, graph))
            ),
          },
        ];
  });

  const hiddenRanges = (rdf.hidden || []).filter(
    ([subject, predicate, object]) =>
      termToIri(predicate, graph) === rdfsRange &&
      termToIri(subject, graph) &&
      termToIri(object, graph)
  );
  const hidden = hiddenRanges.flatMap(([subject, , object]) =>
    (classKeys.get(termToIri(subject, graph)) || [])
      .filter(({ range }) => range && range !== termToIri(object, graph))
      .map(({ node, name, value }) => ({
        case: 'hidden-range',
        items: [nodeItem(node, rdf)],
        property: name,
        drawn: value,
        hidden: termToText(object, graph),
      }))
  );
  return [...separate, ...hidden];
};
