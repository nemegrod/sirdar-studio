import { ASSETS, ONTOLOGY } from './layers';
import { nodeToIri } from './nodeNames';
import { subjectsOfPlain } from './statements';
import { termForIri, termToIri } from './terms';
import { writeTurtle } from './turtle';

// The hidden content of a diagram: statements that are not drawn (LLD 5.10).
// All functions take the whole diagram. Those that change something return the
// new `rdf` part, or the same reference when nothing had to change.

// The statement with IRIs in place of nodes and names, for comparing and writing
const toPlain = (statement, graph) =>
  statement.map((term) => {
    if (term.blank !== undefined) {
      return { blank: term.blank };
    }
    if (term.text !== undefined) {
      const { text, language, datatype } = term;
      return {
        text,
        ...(language && { language }),
        ...(datatype && { datatype: termToIri(datatype, graph) }),
      };
    }
    return { iri: termToIri(term, graph) };
  });

const plainHidden = (graph) =>
  (graph.rdf.hidden || []).map((statement) => toPlain(statement, graph));

// The blank nodes that these statements lead to, directly or through others
const reachedFrom = (statements, objectsByBlank) => {
  const reached = new Set();
  const waiting = [statements.map(([, , object]) => object.blank)];
  while (waiting.length > 0) {
    waiting.pop().forEach((blank) => {
      if (blank !== undefined && !reached.has(blank)) {
        reached.add(blank);
        waiting.push(objectsByBlank.get(blank) || []);
      }
    });
  }
  return reached;
};

// The blank nodes that the statements about the IRIs accepted by `isChosen` lead
// to (`chosen`), and those that anything else leads to (`others`). `loose` are
// the blank nodes that no named subject leads to, with those that they lead to.
const divide = (graph, isChosen) => {
  const plain = plainHidden(graph);
  const objectsByBlank = new Map();
  plain.forEach(([subject, , object]) => {
    if (subject.blank !== undefined && object.blank !== undefined) {
      if (!objectsByBlank.has(subject.blank)) {
        objectsByBlank.set(subject.blank, []);
      }
      objectsByBlank.get(subject.blank).push(object.blank);
    }
  });

  const named = plain.filter(([subject]) => subject.iri !== undefined);
  const fromChosen = named.filter(([subject]) => isChosen(subject.iri));
  const fromOthers = named.filter(([subject]) => !isChosen(subject.iri));
  const fromNamed = reachedFrom(named, objectsByBlank);
  const loose = plain.filter(
    ([subject]) => subject.blank !== undefined && !fromNamed.has(subject.blank)
  );
  return {
    plain,
    chosen: reachedFrom(fromChosen, objectsByBlank),
    others: reachedFrom([...fromOthers, ...loose], objectsByBlank),
    loose: new Set([
      ...loose.map(([subject]) => subject.blank),
      ...reachedFrom(loose, objectsByBlank),
    ]),
  };
};

const addTo = (map, key, value) => {
  if (!map.has(key)) {
    map.set(key, []);
  }
  map.get(key).push(value);
};

// What does not depend on captions or namespaces, kept for each list of hidden
// statements: where each named subject and blank node stands, and which
// statements lead to each blank node
const cachedIndexes = new WeakMap();

const indexOf = (hidden) => {
  if (!cachedIndexes.has(hidden)) {
    const named = new Map();
    const blanks = new Map();
    const leadingTo = new Map();
    hidden.forEach(([subject, , object], position) => {
      if (subject.blank !== undefined) {
        addTo(blanks, subject.blank, position);
      } else {
        const { node, name, iri } = subject;
        const key =
          node !== undefined
            ? 'node ' + node
            : name !== undefined
            ? 'name ' + name
            : 'iri ' + iri;
        if (!named.has(key)) {
          named.set(key, { term: subject, positions: [] });
        }
        named.get(key).positions.push(position);
      }
      if (object.blank !== undefined) {
        addTo(leadingTo, object.blank, position);
      }
    });
    cachedIndexes.set(hidden, { named, blanks, leadingTo });
  }
  return cachedIndexes.get(hidden);
};

// The statements about these IRIs, with the blank nodes that only they lead to.
// The panel asks at each change of the diagram, so only the named subjects and
// what these statements lead to are looked at, not all hidden content.
const hiddenAboutIris = (graph, iris) => {
  const hidden = graph.rdf.hidden;
  if (!hidden || iris.size === 0) {
    return [];
  }
  const { named, blanks, leadingTo } = indexOf(hidden);
  const chosen = new Set();
  named.forEach(({ term, positions }) => {
    if (iris.has(termToIri(term, graph))) {
      positions.forEach((position) => chosen.add(position));
    }
  });

  const reached = new Set();
  const reach = (position) => {
    const { blank } = hidden[position][2];
    if (blank !== undefined) {
      reached.add(blank);
    }
  };
  chosen.forEach(reach);
  // A Set also visits what is added while it is gone through
  reached.forEach((blank) => (blanks.get(blank) || []).forEach(reach));

  // A blank node that something else leads to as well is shared, and so is all
  // that it leads to
  const shared = new Set(
    [...reached].filter((blank) =>
      (leadingTo.get(blank) || []).some((position) => {
        const subject = hidden[position][0];
        return subject.blank === undefined
          ? !chosen.has(position)
          : !reached.has(subject.blank);
      })
    )
  );
  shared.forEach((blank) =>
    (blanks.get(blank) || []).forEach((position) => {
      const object = hidden[position][2].blank;
      if (reached.has(object)) {
        shared.add(object);
      }
    })
  );

  const positions = [...chosen];
  reached.forEach((blank) => {
    if (!shared.has(blank)) {
      (blanks.get(blank) || []).forEach((position) => positions.push(position));
    }
  });
  return positions.sort((a, b) => a - b).map((position) => hidden[position]);
};

const irisOf = (nodes, rdf) =>
  new Set(nodes.map((node) => nodeToIri(node, rdf)));

// The hidden content about a node, or all of it for null
export const hiddenAbout = (graph, nodeId) => {
  if (nodeId === null) {
    return graph.rdf.hidden || [];
  }
  const nodes = graph.nodes.filter(({ id }) => id === nodeId);
  return hiddenAboutIris(graph, irisOf(nodes, graph.rdf));
};

// The hidden content that goes when these nodes are deleted. What is about an
// IRI that a remaining node also has stays.
export const hiddenDeletedWith = (graph, nodeIds) => {
  const ids = new Set(nodeIds);
  const iris = irisOf(
    graph.nodes.filter(({ id }) => ids.has(id)),
    graph.rdf
  );
  irisOf(
    graph.nodes.filter(({ id }) => !ids.has(id)),
    graph.rdf
  ).forEach((iri) => iris.delete(iri));
  return hiddenAboutIris(graph, iris);
};

// The same statements as Turtle, with the prefixes that they use
export const hiddenAsTurtle = (graph, nodeId) =>
  writeTurtle(
    subjectsOfPlain(
      toPlainStatements(graph, hiddenAbout(graph, nodeId))
    ).list(),
    graph.rdf
  );

// `rdf` with these lists. An empty list is not stored.
export const withContent = (rdf, { hidden = [], domainRange = [] }) => {
  const { hidden: oldHidden, domainRange: oldDomainRange, ...rest } = rdf;
  return {
    ...rest,
    ...(hidden.length > 0 && { hidden }),
    ...(domainRange.length > 0 && { domainRange }),
  };
};

const mapNodeTerms = ({ hidden = [], domainRange = [] }, mapTerm) => {
  const map = (term) => (term.node === undefined ? term : mapTerm(term));
  return {
    hidden: hidden.map((statement) => statement.map(map)),
    domainRange: domainRange.map((entry) => ({
      ...entry,
      statements: entry.statements.map((statement) => statement.map(map)),
    })),
  };
};

const hasContent = ({ hidden, domainRange }) => !!hidden || !!domainRange;

// Gives the nodes in hidden content and separate statements other ids. A node
// that is not in the Map keeps its id. This is used for an import and a merge.
export const mapNodeIds = (rdf, nodeIdMap) =>
  hasContent(rdf)
    ? withContent(
        rdf,
        mapNodeTerms(rdf, ({ node }) => ({ node: nodeIdMap.get(node) ?? node }))
      )
    : rdf;

// Names the things whose nodes are not in `nodes` in another way
const withOnlyNodes = (graph, content, nodes) => {
  const ids = new Set(nodes.map(({ id }) => id));
  const remaining = { ...graph, nodes };
  return mapNodeTerms(content, (term) =>
    ids.has(term.node) ? term : termForIri(termToIri(term, graph), remaining)
  );
};

// `rdf` after the deletion of these nodes, worked out from the diagram before it
export const deleteHiddenWith = (graph, nodeIds) => {
  const { rdf } = graph;
  if (!hasContent(rdf) || nodeIds.length === 0) {
    return rdf;
  }
  const deleted = new Set(hiddenDeletedWith(graph, nodeIds));
  const content = {
    ...rdf,
    hidden: (rdf.hidden || []).filter((statement) => !deleted.has(statement)),
  };
  const ids = new Set(nodeIds);
  const nodes = graph.nodes.filter(({ id }) => !ids.has(id));
  return withContent(rdf, withOnlyNodes(graph, content, nodes));
};

// `rdf` for a copy of these nodes. All blank nodes that the statements lead to
// come along, so that no copied statement ends in nothing. Separate statements
// come along whole; `withUsedEntries` leaves out those that the copy does not use.
export const rdfForSelection = (graph, nodes) => {
  const { rdf } = graph;
  if (!hasContent(rdf)) {
    return rdf;
  }
  const iris = irisOf(nodes, rdf);
  const { plain, chosen } = divide(graph, (iri) => iris.has(iri));
  const hidden = (rdf.hidden || []).filter((statement, i) => {
    const { iri, blank } = plain[i][0];
    return iri !== undefined ? iris.has(iri) : chosen.has(blank);
  });
  return withContent(rdf, withOnlyNodes(graph, { ...rdf, hidden }, nodes));
};

// `rdf` with more hidden content. A blank node whose label is taken gets the next
// free one.
export const addHidden = (graph, hidden) => {
  if (hidden.length === 0) {
    return graph.rdf;
  }
  const labelsOf = (statements) =>
    statements
      .flat()
      .flatMap(({ blank }) => (blank === undefined ? [] : [blank]));
  const taken = new Set(labelsOf(graph.rdf.hidden || []));
  const added = new Set(labelsOf(hidden));
  const newLabels = new Map();
  let number = 1;
  added.forEach((label) => {
    if (!taken.has(label)) {
      newLabels.set(label, label);
      return;
    }
    while (taken.has('b' + number) || added.has('b' + number)) {
      number++;
    }
    newLabels.set(label, 'b' + number);
    number++;
  });
  return withContent(graph.rdf, {
    ...graph.rdf,
    hidden: [
      ...(graph.rdf.hidden || []),
      ...hidden.map((statement) =>
        statement.map((term) =>
          term.blank === undefined ? term : { blank: newLabels.get(term.blank) }
        )
      ),
    ],
  });
};

// The statements of `hidden`, stored as in this diagram, with IRIs
export const toPlainStatements = (graph, hidden) =>
  hidden.map((statement) => toPlain(statement, graph));

// The hidden content that belongs to the shown layers, with IRIs (FR-026(f)).
// What is about an individual belongs to Assets, everything else to Ontology,
// and a blank node goes with the statements that lead to it.
export const shownHidden = (graph, shown) => {
  if (!graph.rdf.hidden) {
    return [];
  }
  const irisIn = (layer) =>
    irisOf(
      graph.nodes.filter((node) => node.layer === layer),
      graph.rdf
    );
  const classes = irisIn(ONTOLOGY);
  const individuals = irisIn(ASSETS);
  const isShown = (iri) =>
    shown[individuals.has(iri) && !classes.has(iri) ? ASSETS : ONTOLOGY];
  const { plain, chosen, loose } = divide(graph, isShown);
  return plain.filter(([{ iri, blank }]) =>
    iri !== undefined
      ? isShown(iri)
      : chosen.has(blank) || (shown[ONTOLOGY] && loose.has(blank))
  );
};
