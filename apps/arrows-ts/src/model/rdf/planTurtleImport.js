import { Point } from '../Point';
import { validate } from '../styling';
import { withClassStyles } from './classStyle';
import {
  addDomainRanges,
  disagreements,
  domainRangeStatements,
  readDomainRange,
} from './domainRange';
import { addHidden, toPlainStatements, withContent } from './hidden';
import { ASSETS, ONTOLOGY } from './layers';
import {
  isLanguageTag,
  isLinkKey,
  isRepeatable,
  parseLiteral,
  rangeOf,
  rdfsLabel as label,
  xsdString,
} from './literals';
import { missingFrom } from './matching';
import { builtInPrefixes, isReserved, nameForIri, nameToIri } from './names';
import { mergeFilePrefixes } from './namespaces';
import { labelOf, nodeToIri, withLabel, withoutUntouched } from './nodeNames';
import { freeKey } from './nodeProperties';
import { arrowKind, axiomNames, getPropertySettings } from './predicates';
import { readSide, readUnions, sides } from './sides';
import {
  asPlainStatements,
  diagramToStatements,
  inferredDatatypes,
} from './statements';
import { termForIri } from './terms';
import { maxPropertyArrows } from './turtleText';

// Turtle that has been read becomes a drawing and hidden content (LLD 5.09).
// Everything here is worked out from the open diagram and the statements of the
// file, and nothing is changed in either. Names from the file are only ever keys
// in a Map until they are put in a node.

// A property is drawn from each class in its domains to each class in its ranges.
// An import draws at most `maxPropertyArrows` new arrows for properties. It is more
// than a file of 2 MB can give without unions, while a few long unions could give
// billions. A property that does not fit is hidden content.

// The space between circles in the grid of new nodes
const gridSpace = 100;

const allLayers = { [ONTOLOGY]: true, [ASSETS]: true };

const [rdfPrefix, rdfsPrefix, owlPrefix] = builtInPrefixes;
const rdf = (name) => rdfPrefix.namespace + name;
const rdfs = (name) => rdfsPrefix.namespace + name;
const owl = (name) => owlPrefix.namespace + name;

const typeIri = rdf('type');
const typeName = 'rdf:type';
const sameAs = owl('sameAs');
const axiomsByIri = new Map(
  axiomNames.map((name) => [
    nameToIri(name, { baseIri: '', prefixes: [] }).iri,
    name,
  ])
);
const objectProperty = owl('ObjectProperty');
const datatypeProperty = owl('DatatypeProperty');
const flagsByType = new Map([
  [owl('FunctionalProperty'), 'functional'],
  [owl('TransitiveProperty'), 'transitive'],
  [owl('SymmetricProperty'), 'symmetric'],
]);
const referencesByPredicate = new Map([
  [rdfs('subPropertyOf'), 'subPropertyOf'],
  [owl('inverseOf'), 'inverseOf'],
]);

const classTypes = new Set([owl('Class'), rdfs('Class')]);
const propertyTypes = new Set([
  rdf('Property'),
  ...[
    'ObjectProperty',
    'DatatypeProperty',
    'AnnotationProperty',
    'OntologyProperty',
    'FunctionalProperty',
    'InverseFunctionalProperty',
    'TransitiveProperty',
    'SymmetricProperty',
    'AsymmetricProperty',
    'ReflexiveProperty',
    'IrreflexiveProperty',
    'DeprecatedProperty',
  ].map(owl),
]);
// Predicates between two properties
const propertyPredicates = new Set([
  rdfs('subPropertyOf'),
  owl('inverseOf'),
  owl('equivalentProperty'),
  owl('propertyDisjointWith'),
]);

const push = (map, key, value) => {
  if (!map.has(key)) {
    map.set(key, []);
  }
  map.get(key).push(value);
};

const unique = (values) => [...new Set(values)];

const uniqueStatements = (statements) => {
  const keys = new Set();
  return statements.filter((statement) => {
    const key = JSON.stringify(statement);
    return !keys.has(key) && keys.add(key);
  });
};

// The unions that can be drawn, out of those that `readUnions` found. If one is
// repeated for the same property and side, none of them can: the drawing gives
// back only one, and the export leaves out one hidden statement that equals a
// drawn one. A repeated one that the diagram already has is still known, so that
// this does not count where the file is compared with the diagram.
const readDrawableUnions = (statements, allUnions) => {
  const unions = new Map(allUnions);
  const byMeaning = new Map();
  statements.forEach((statement) => {
    const { blank } = statement[2];
    if (unions.has(blank)) {
      const { property, side, iris } = readSide(statement, unions);
      push(
        byMeaning,
        JSON.stringify([property, side, [...iris].sort()]),
        blank
      );
    }
  });
  byMeaning.forEach((blanks) => {
    if (blanks.length > 1) {
      blanks.forEach((blank) => unions.delete(blank));
    }
  });
  return unions;
};

const createLookup = (graph) => {
  const known = new Map();
  return (property, side) => {
    const key = `${side} ${property}`;
    if (!known.has(key)) {
      known.set(key, readDomainRange(graph, property, side));
    }
    return known.get(key);
  };
};

// The statements of the file that the diagram does not have, in the diagram's own
// export or in hidden content. A domain or range that the diagram has in another
// form counts as known, since the user can have added classes to it.
const statementsNotIn = (graph, statements, unions) => {
  const missing = missingFrom(
    asPlainStatements(diagramToStatements(graph, allLayers).subjects),
    statements
  );
  const lookup = createLookup(graph);
  const known = new Set();
  missing.forEach((statement) => {
    const given = readSide(statement, unions);
    if (!given) {
      return;
    }
    const { states, shows } = lookup(given.property, given.side);
    if (states(given.iris) && shows(given.iris)) {
      known.add(statement);
      given.parts.forEach((part) => known.add(part));
    }
  });
  return missing.filter((statement) => !known.has(statement));
};

// `rdf` without the hidden domains and ranges of these properties that the
// diagram now has as imported statements and draws in full. If `given`, what the
// file says about domains and ranges, has such a one, the hidden declaration of
// what is drawn goes too, so that it does not outlive the arrow or key.
const withoutDrawnSides = (graph, properties, given) => {
  const { hidden = [] } = graph.rdf;
  const plain = toPlainStatements(graph, hidden);
  const unions = readDrawableUnions(plain, readUnions(plain));
  const lookup = createLookup(graph);
  const isDrawn = ({ property, side, iris }) => {
    const { stores, shows } = lookup(property, side);
    return stores(iris) && shows(iris);
  };
  const drawn = new Set();
  const declarations = [];
  plain.forEach((statement) => {
    const [{ iri: subject }, { iri: predicate }, { iri: object }] = statement;
    if (!properties.has(subject)) {
      return;
    }
    const hiddenSide = readSide(statement, unions);
    if (hiddenSide && isDrawn(hiddenSide)) {
      [statement, ...hiddenSide.parts].forEach((part) => drawn.add(part));
    } else if (
      predicate === typeIri &&
      [objectProperty, datatypeProperty].includes(object) &&
      (given.get(subject) || []).some(isDrawn)
    ) {
      declarations.push(statement);
    }
  });
  if (declarations.length > 0) {
    const { classArrows, classKeys } = readDiagram(graph);
    const keyIris = new Set(classKeys.map(({ iri }) => iri));
    declarations
      .filter(([{ iri: property }, , { iri: type }]) =>
        (type === objectProperty ? classArrows : keyIris).has(property)
      )
      .forEach((statement) => drawn.add(statement));
  }
  return drawn.size === 0
    ? graph.rdf
    : withContent(graph.rdf, {
        ...graph.rdf,
        hidden: hidden.filter((_, i) => !drawn.has(plain[i])),
      });
};

// The IRIs in the file by what they are, before anything is drawn
const readKinds = (statements) => {
  const classes = new Set();
  const properties = new Set();
  const others = new Set();
  const subjects = new Set();
  const typesOf = new Map();
  const add = (set, { iri }) => iri !== undefined && set.add(iri);

  statements.forEach(([subject, { iri: predicate }, object]) => {
    add(subjects, subject);
    properties.add(predicate);
    if (object.datatype !== undefined) {
      others.add(object.datatype);
    }
    if (predicate === typeIri) {
      add(classes, object);
      if (subject.iri !== undefined && object.iri !== undefined) {
        push(typesOf, subject.iri, object.iri);
      }
      if (classTypes.has(object.iri)) {
        add(classes, subject);
      } else if (propertyTypes.has(object.iri)) {
        add(properties, subject);
      } else if ([rdfs('Datatype'), owl('Ontology')].includes(object.iri)) {
        add(others, subject);
      }
    } else if (axiomsByIri.has(predicate)) {
      add(classes, subject);
      add(classes, object);
    } else if (propertyPredicates.has(predicate)) {
      add(properties, subject);
      add(properties, object);
    } else if (sides.has(predicate)) {
      add(properties, subject);
    }
  });
  return { classes, properties, others, subjects, typesOf };
};

// The nodes and names of the open diagram, by IRI. The first one counts.
const readDiagram = (graph) => {
  const nodes = new Map();
  const propertyNames = new Map();
  const datatypeNames = new Map();
  // For each property that is an arrow between classes, a Map from the pairs of
  // classes that have it, as [from, to] in JSON, to those pairs
  const classArrows = new Map();
  const classKeys = [];
  const add = (map, iri, value) => {
    if (iri && !map.has(iri)) {
      map.set(iri, value);
    }
  };

  const byId = new Map();
  graph.nodes.forEach((node) => {
    const iri = nodeToIri(node, graph.rdf);
    byId.set(node.id, { node, iri });
    add(nodes, iri, node);
  });
  graph.relationships.forEach(({ fromId, toId, type }) => {
    const from = byId.get(fromId);
    const to = byId.get(toId);
    const { iri } = nameToIri(type, graph.rdf);
    if (!from || !to || iri === null || isReserved(iri)) {
      return;
    }
    const kind = arrowKind(from.node, to.node);
    add(propertyNames, iri, type.trim());
    if (kind === 'classes') {
      if (!classArrows.has(iri)) {
        classArrows.set(iri, new Map());
      }
      const pair = [from.iri, to.iri];
      classArrows.get(iri).set(JSON.stringify(pair), pair);
    }
  });
  graph.nodes.forEach((node) =>
    Object.entries(node.properties).forEach(([key, value]) => {
      const { iri } = nameToIri(key, graph.rdf);
      const isProperty = iri !== null && !isReserved(iri);
      if (isProperty) {
        add(propertyNames, iri, key.trim());
      }
      if (node.layer === ONTOLOGY && isProperty) {
        classKeys.push({ node, iri });
        add(datatypeNames, rangeOf(value, graph.rdf), String(value).trim());
      } else {
        const { datatype, datatypeName, isUnusable } = parseLiteral(
          value,
          graph.rdf
        );
        if (datatype && !isUnusable) {
          add(datatypeNames, datatype, datatypeName);
        }
      }
    })
  );
  return {
    nodes,
    propertyNames,
    datatypeNames,
    classArrows,
    classKeys,
  };
};

// The names of what the file names, each worked out once (FR-024)
const createNames = (diagram, rdfPart) => {
  const cached = (read) => {
    const names = new Map();
    return (iri) => {
      if (!names.has(iri)) {
        names.set(iri, read(iri));
      }
      return names.get(iri);
    };
  };
  const withPrefix = (iri) => nameForIri(iri, { ...rdfPart, baseIri: '' });
  // The panels look keys up in plain objects, where a name such as
  // `hasOwnProperty` or `__proto__` has a meaning of its own
  const isSafe = (name) => !(name in Object.prototype);
  const ofNode = cached((iri) => nameForIri(iri, rdfPart));
  return {
    ofNode,
    ofProperty: cached(
      (iri) =>
        [diagram.propertyNames.get(iri), ofNode(iri)].find(
          (name) => name && isSafe(name)
        ) ?? withPrefix(iri)
    ),
    // A datatype after a value needs a prefix or a full IRI (FR-016(g))
    ofDatatype: cached(
      (iri) => diagram.datatypeNames.get(iri) ?? withPrefix(iri)
    ),
  };
};

const createIds = (entities) => {
  const taken = new Set(entities.map(({ id }) => id));
  let number = entities.length;
  return () => {
    while (taken.has('n' + number)) {
      number++;
    }
    return 'n' + number++;
  };
};

// The value of a key that gives this literal back, or null if there is none
const writeLiteral = (literal, plainDatatype, names, rdfPart) => {
  const { text, language, datatype = xsdString } = literal;
  const isSame = (value, defaultDatatype) => {
    const read = parseLiteral(value, rdfPart);
    return (
      !read.isUnusable &&
      read.literal === text &&
      (language
        ? read.language === language
        : !read.language && (read.datatype || defaultDatatype) === datatype)
    );
  };

  if (language) {
    const value = `"${text}"@${language}`;
    return isSame(value) ? value : null;
  }
  if (
    datatype === xsdString &&
    plainDatatype === xsdString &&
    isSame(text, xsdString)
  ) {
    return text;
  }
  const name = names.ofDatatype(datatype);
  const value = `"${text}"^^${name}`;
  return name !== null && isSame(value) ? value : null;
};

// The drawn radius of every node, in both layers, by id
export const nodeRadii = (graph) =>
  new Map(
    withClassStyles(graph).nodes.map((node) => {
      const valueOf = (key) =>
        Number(
          validate(
            key,
            Object.hasOwn(node.style, key) ? node.style[key] : graph.style[key]
          )
        );
      return [node.id, valueOf('radius') + valueOf('border-width')];
    })
  );

// Places the new nodes in a grid to the right of all others, in the order in
// which they are reached along the arrows
const placeNodes = (graph, newNodeIds) => {
  if (newNodeIds.length === 0) {
    return graph;
  }
  const isNew = new Set(newNodeIds);
  const radii = nodeRadii(graph);

  let right = -Infinity;
  let top = Infinity;
  let largest = 0;
  graph.nodes.forEach(({ id, position }) => {
    if (isNew.has(id)) {
      largest = Math.max(largest, radii.get(id));
    } else {
      right = Math.max(right, position.x + radii.get(id));
      top = Math.min(top, position.y - radii.get(id));
    }
  });
  const isOnly = isNew.size === graph.nodes.length;
  const left = isOnly ? 0 : right + gridSpace + largest;
  const first = isOnly ? 0 : top + largest;
  const distance = 2 * largest + gridSpace;

  const neighbours = new Map();
  graph.relationships.forEach(({ fromId, toId }) => {
    if (isNew.has(fromId) && isNew.has(toId)) {
      push(neighbours, fromId, toId);
      push(neighbours, toId, fromId);
    }
  });
  const order = new Set();
  newNodeIds.forEach((id) => {
    if (order.has(id)) {
      return;
    }
    // The loop also reaches what is added to the list meanwhile
    const reached = [id];
    order.add(id);
    for (const current of reached) {
      (neighbours.get(current) || []).forEach((neighbour) => {
        if (!order.has(neighbour)) {
          order.add(neighbour);
          reached.push(neighbour);
        }
      });
    }
  });

  const columns = Math.ceil(Math.sqrt(newNodeIds.length));
  const positions = new Map(
    [...order].map((id, i) => [
      id,
      new Point(
        left + (i % columns) * distance,
        first + Math.floor(i / columns) * distance
      ),
    ])
  );
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      isNew.has(node.id) ? { ...node, position: positions.get(node.id) } : node
    ),
  };
};

// The properties that get arrows or keys, from everything that the file says
// about their domains and ranges. `touched` are those that the file says
// something new about.
const planProperties = (touched, { given, hasRange, typesOf }, context) => {
  const { graph, diagram, names, canBeClass } = context;
  const products = [];
  const keys = [];
  let arrowsLeft = maxPropertyArrows;
  let arrowLimitReached = false;

  // A missing side is taken from the diagram
  const shownClasses = (property, side) =>
    unique(
      domainRangeStatements(graph, property, side)
        .flat()
        .filter(({ term }) => term.node !== undefined)
        .map(({ iri }) => iri)
    );

  // How many of these pairs the diagram has. The product itself can be huge.
  const drawnPairs = (property, domains, ranges) => {
    const from = new Set(domains);
    const to = new Set(ranges);
    return [...(diagram.classArrows.get(property)?.values() ?? [])].filter(
      (pair) => from.has(pair[0]) && to.has(pair[1])
    ).length;
  };

  touched.forEach((index, property) => {
    const types = typesOf.get(property) || [];
    const isDatatype = types.includes(datatypeProperty);
    const isObject =
      types.includes(objectProperty) ||
      (!isDatatype && diagram.classArrows.has(property));
    const name = names.ofProperty(property);
    if ((!isObject && !isDatatype) || name === null || isReserved(property)) {
      return;
    }

    const statementsOn = (side) =>
      (given.get(property) || []).filter((entry) => entry.side === side);
    const classesOn = (side) =>
      unique(
        statementsOn(side)
          .filter(({ iris }) => iris.every(canBeClass))
          .flatMap(({ iris }) => iris)
      );

    if (isObject) {
      const fromFile = ['domain', 'range'].map(classesOn);
      if (fromFile.flat().length === 0) {
        return;
      }
      const [domains, ranges] = fromFile.map((classes, i) =>
        classes.length > 0
          ? classes
          : shownClasses(property, ['domain', 'range'][i])
      );
      if (domains.length === 0 || ranges.length === 0) {
        return;
      }
      const drawn = drawnPairs(property, domains, ranges);
      const count = domains.length * ranges.length - drawn;
      if (count <= arrowsLeft) {
        arrowsLeft -= count;
        products.push({ index, property, name, domains, ranges });
      } else {
        arrowLimitReached = true;
      }
      return;
    }

    const range = statementsOn('range')
      .filter(({ iris }) => iris.length === 1)
      .map(({ iris: [iri] }) => ({ iri, name: names.ofDatatype(iri) }))
      .find(
        (datatype) => rangeOf(datatype.name, context.rdfPart) === datatype.iri
      );
    if (range || !hasRange.has(property)) {
      keys.push({
        property,
        name,
        domains: classesOn('domain'),
        range: range ? range.name : '',
      });
    }
  });
  return { products, keys, arrowLimitReached };
};

// `settings` has {property, name, flags, references} for each drawn property that
// the file says something new about. What the diagram has is not replaced.
const withSettings = (graph, settings) => {
  const changed = new Map();
  settings.forEach(({ name, flags, references }, property) => {
    const present = getPropertySettings(graph, name);
    const result = { ...present };
    flags.forEach((flag) => {
      result[flag] = true;
    });
    references.forEach((reference, key) => {
      result[key] = present[key] || reference;
    });
    if (Object.keys(result).some((key) => result[key] !== present[key])) {
      changed.set(property, { name, ...result });
    }
  });
  if (changed.size === 0) {
    return graph.rdf;
  }

  const written = new Set();
  const objectProperties = graph.rdf.objectProperties.flatMap((entry) => {
    const { iri } = nameToIri(entry.name, graph.rdf);
    if (!changed.has(iri)) {
      return [entry];
    }
    if (written.has(iri)) {
      return [];
    }
    written.add(iri);
    return [{ ...changed.get(iri), name: entry.name }];
  });
  changed.forEach((entry, iri) => {
    if (!written.has(iri)) {
      objectProperties.push(entry);
    }
  });
  return { ...graph.rdf, objectProperties };
};

export const planTurtleImport = (openGraph, document) => {
  const graph = withoutUntouched(openGraph);
  const statements = uniqueStatements(document.statements);
  const allUnions = readUnions(statements);
  const added = statementsNotIn(graph, statements, allUnions);
  if (added.length === 0) {
    return { nothingNew: true };
  }
  const unions = readDrawableUnions(statements, allUnions);

  const { rdf: rdfPart, renamedPrefixes } = mergeFilePrefixes(
    graph.rdf,
    document,
    graph
  );
  const diagram = readDiagram(graph);
  const names = createNames(diagram, rdfPart);
  const kinds = readKinds(statements);

  const canBeNode = (iri) => !isReserved(iri) && names.ofNode(iri) !== null;
  const canBeClass = (iri) =>
    diagram.nodes.has(iri)
      ? diagram.nodes.get(iri).layer === ONTOLOGY
      : canBeNode(iri);

  // 1. The properties to draw between classes and on them
  const given = new Map();
  const hasRange = new Set();
  statements.forEach((statement) => {
    const [subject, predicate] = statement;
    if (sides.get(predicate.iri) === 'range' && subject.iri !== undefined) {
      hasRange.add(subject.iri);
    }
    const entry = readSide(statement, unions);
    if (entry) {
      push(given, entry.property, entry);
    }
  });
  const touched = new Map();
  added.forEach(([subject, predicate, object], index) => {
    const isAboutUse =
      sides.has(predicate.iri) ||
      (predicate.iri === typeIri &&
        [objectProperty, datatypeProperty].includes(object.iri));
    if (isAboutUse && subject.iri !== undefined && !touched.has(subject.iri)) {
      touched.set(subject.iri, index);
    }
  });
  const { products, keys, arrowLimitReached } = planProperties(
    touched,
    { given, hasRange, typesOf: kinds.typesOf },
    { graph, diagram, names, canBeClass, rdfPart }
  );

  // 2. The new nodes, in the order of the file
  const classes = new Set(kinds.classes);
  products.forEach(({ domains, ranges }) =>
    [...domains, ...ranges].forEach((iri) => classes.add(iri))
  );
  keys.forEach(({ domains }) => domains.forEach((iri) => classes.add(iri)));
  const canBeIndividual = (iri) =>
    diagram.nodes.has(iri)
      ? diagram.nodes.get(iri).layer === ASSETS
      : canBeNode(iri) &&
        !classes.has(iri) &&
        !kinds.properties.has(iri) &&
        !kinds.others.has(iri) &&
        !diagram.propertyNames.has(iri);
  const predicateName = (iri) => {
    if (iri === sameAs) {
      return 'owl:sameAs';
    }
    return isReserved(iri) ? null : names.ofProperty(iri);
  };
  const linked = new Set(
    statements
      .filter(
        ([subject, predicate, object]) =>
          subject.iri !== undefined &&
          object.iri !== undefined &&
          canBeIndividual(subject.iri) &&
          predicateName(predicate.iri) !== null
      )
      .map(([, , object]) => object.iri)
  );

  const nodes = new Map(diagram.nodes);
  const newNodes = [];
  const nextNodeId = createIds(graph.nodes);
  const addNode = (iri) => {
    if (iri === undefined || nodes.has(iri) || !canBeNode(iri)) {
      return;
    }
    const isIndividual =
      canBeIndividual(iri) && (kinds.subjects.has(iri) || linked.has(iri));
    if (!classes.has(iri) && !isIndividual) {
      return;
    }
    const node = {
      id: nextNodeId(),
      position: new Point(0, 0),
      caption: '',
      // Fixed from the start (FR-033(e))
      iri: names.ofNode(iri),
      style: {},
      labels: [],
      properties: {},
      layer: classes.has(iri) ? ONTOLOGY : ASSETS,
    };
    nodes.set(iri, node);
    newNodes.push(node);
  };
  statements.forEach(([subject, , object]) => {
    addNode(subject.iri);
    addNode(object.iri);
  });
  const layerOf = (iri) => nodes.get(iri)?.layer;

  // 3. The new arrows, in the order of the file
  const arrows = [];
  const addArrow = (index, name, from, to) =>
    arrows.push({
      index,
      type: name,
      fromId: nodes.get(from).id,
      toId: nodes.get(to).id,
    });
  added.forEach(([{ iri: from }, { iri: predicate }, { iri: to }], index) => {
    if (!nodes.has(from) || !nodes.has(to)) {
      return;
    }
    const layers = `${layerOf(from)} ${layerOf(to)}`;
    if (layers === `${ONTOLOGY} ${ONTOLOGY}` && axiomsByIri.has(predicate)) {
      addArrow(index, axiomsByIri.get(predicate), from, to);
    } else if (layers === `${ASSETS} ${ONTOLOGY}` && predicate === typeIri) {
      addArrow(index, typeName, from, to);
    } else if (layers === `${ASSETS} ${ASSETS}`) {
      const name = predicateName(predicate);
      if (name !== null) {
        addArrow(index, name, from, to);
      }
    }
  });
  products.forEach(({ index, property, name, domains, ranges }) => {
    const drawnPairs = diagram.classArrows.get(property);
    domains.forEach((from) =>
      ranges.forEach((to) => {
        if (!drawnPairs?.has(JSON.stringify([from, to]))) {
          addArrow(index, name, from, to);
        }
      })
    );
  });
  const nextRelationshipId = createIds(graph.relationships);
  const newRelationships = arrows
    .sort((a, b) => a.index - b.index)
    .map(({ type, fromId, toId }) => ({
      id: nextRelationshipId(),
      type,
      style: {},
      properties: {},
      fromId,
      toId,
    }));

  // 4. The keys on classes, then the literals, whose form depends on them
  const keysByNode = new Map();
  const keysOf = (node) => {
    if (!keysByNode.has(node)) {
      keysByNode.set(
        node,
        new Map(
          Object.entries(node.properties).map(([key, value]) => [
            nameToIri(key, rdfPart).iri,
            { key, value },
          ])
        )
      );
    }
    return keysByNode.get(node);
  };
  const changedNodes = new Set();
  const setKey = (node, iri, key, value) => {
    keysOf(node).set(iri, { key, value });
    changedNodes.add(node);
  };
  const setRange = (node, property, range) => {
    const { key, value } = keysOf(node).get(property);
    if (range !== '' && String(value ?? '').trim() === '') {
      setKey(node, property, key, range);
    }
  };
  // The nodes that get repeated values, with all their properties so far
  const repeated = new Map();
  const addValue = (node, name, value) => {
    if (!repeated.has(node)) {
      repeated.set(node, { ...node.properties });
    }
    const properties = repeated.get(node);
    properties[freeKey({ properties }, name)] = value;
    changedNodes.add(node);
  };
  const nodesWithKey = new Map();
  diagram.classKeys.forEach(({ node, iri }) => push(nodesWithKey, iri, node));
  keys.forEach(({ property, name, domains, range }) => {
    if (domains.length === 0) {
      (nodesWithKey.get(property) || []).forEach((node) =>
        setRange(node, property, range)
      );
    }
    domains.forEach((iri) => {
      const node = nodes.get(iri);
      if (keysOf(node).has(property)) {
        setRange(node, property, range);
      } else {
        setKey(node, property, name, range);
      }
    });
  });

  const allNodes = [...graph.nodes, ...newNodes];
  // The nodes that get their first label, by the node as it was before
  const labelled = new Map();
  const withKeys = () =>
    allNodes.map((node) =>
      changedNodes.has(node)
        ? {
            ...(labelled.get(node) ?? node),
            // Unlike an assignment, this makes every name an ordinary key
            properties: Object.fromEntries([
              ...Object.entries(repeated.get(node) ?? node.properties),
              ...[...keysOf(node).values()].map(({ key, value }) => [
                key,
                value,
              ]),
            ]),
          }
        : labelled.get(node) ?? node
    );
  const drawn = {
    ...graph,
    rdf: rdfPart,
    nodes: withKeys(),
    relationships: [...graph.relationships, ...newRelationships],
  };

  const inferredDatatype = inferredDatatypes(drawn);
  added.forEach(([{ iri: subject }, { iri: predicate }, object]) => {
    const node = nodes.get(subject);
    if (!node) {
      return;
    }
    if (isLinkKey(predicate)) {
      const value = object.iri === undefined ? null : names.ofNode(object.iri);
      if (value !== null) {
        addValue(node, nameForIri(predicate, rdfPart), value);
      }
      return;
    }
    if (object.text === undefined) {
      return;
    }
    if (predicate === label) {
      const { text, language, datatype } = object;
      const isPossible =
        text.trim() !== '' &&
        datatype === undefined &&
        (language === undefined || isLanguageTag(language));
      if (!isPossible) {
        return;
      }
      if (!labelOf(labelled.get(node) ?? node, rdfPart)) {
        const withFirst = withLabel(node, object, rdfPart);
        if (withFirst) {
          labelled.set(node, withFirst);
        }
        return;
      }
    }
    if (isRepeatable(predicate)) {
      const value = writeLiteral(object, xsdString, names, rdfPart);
      if (value !== null) {
        addValue(node, nameForIri(predicate, rdfPart), value);
      }
      return;
    }
    if (
      node.layer !== ASSETS ||
      isReserved(predicate) ||
      keysOf(node).has(predicate)
    ) {
      return;
    }
    const key = names.ofProperty(predicate);
    const value = writeLiteral(
      object,
      inferredDatatype(subject, predicate) ?? xsdString,
      names,
      rdfPart
    );
    if (key !== null && value !== null) {
      setKey(node, predicate, key, value);
    }
  });

  // 5. The settings of the properties that are drawn. A datatype property has only
  // "subproperty of".
  const objectProperties = new Set([
    ...diagram.classArrows.keys(),
    ...products.map(({ property }) => property),
  ]);
  const datatypeProperties = new Set([
    ...diagram.classKeys.map(({ iri }) => iri),
    ...keys
      .filter(({ domains }) => domains.length > 0)
      .map(({ property }) => property),
  ]);
  const settings = new Map();
  added.forEach(([{ iri: property }, { iri: predicate }, { iri: value }]) => {
    const isObject = objectProperties.has(property);
    const isDrawn =
      isObject ||
      (datatypeProperties.has(property) && predicate === rdfs('subPropertyOf'));
    if (!isDrawn || value === undefined) {
      return;
    }
    const flag = predicate === typeIri && flagsByType.get(value);
    const reference = referencesByPredicate.get(predicate);
    const name = reference && !isReserved(value) && names.ofProperty(value);
    if (!flag && !name) {
      return;
    }
    if (!settings.has(property)) {
      settings.set(property, {
        name: names.ofProperty(property),
        flags: [],
        references: new Map(),
      });
    }
    const { flags, references } = settings.get(property);
    if (flag) {
      flags.push(flag);
    } else if (!references.has(reference)) {
      references.set(reference, name);
    }
  });
  const withDrawing = {
    ...drawn,
    nodes: withKeys(),
    rdf: withSettings(drawn, settings),
  };

  // 6. The domains and ranges, each kept as the file gives it
  const lookup = createLookup(withDrawing);
  const toTerm = (iri) => {
    const datatype = names.ofDatatype(iri);
    return datatype !== null && rangeOf(datatype, rdfPart) === iri
      ? { name: datatype }
      : { node: nodes.get(iri).id };
  };
  const additions = [...touched.keys()].flatMap((property) =>
    ['domain', 'range'].flatMap((side) => {
      const sets = new Map(
        (given.get(property) || [])
          .filter(
            ({ side: other, iris }) =>
              other === side && lookup(property, side).shows(iris)
          )
          .map(({ iris }) => [JSON.stringify([...iris].sort()), iris])
      );
      return sets.size === 0
        ? []
        : [
            {
              property: names.ofProperty(property),
              side,
              statements: [...sets.values()].map((iris) => iris.map(toTerm)),
            },
          ];
    })
  );
  const withStored = {
    ...withDrawing,
    rdf: addDomainRanges(withDrawing, additions, graph),
  };
  const withSides = {
    ...withStored,
    rdf: withoutDrawnSides(withStored, touched, given),
  };

  // 7. Everything that the drawing does not give back is hidden content
  const toName = (iri) => {
    const name = nameForIri(iri, rdfPart);
    return name === null ? { iri } : { name };
  };
  const toObject = (object) => {
    if (object.text === undefined) {
      return object.blank === undefined
        ? termForIri(object.iri, withSides)
        : object;
    }
    const { datatype, ...literal } = object;
    return datatype === undefined
      ? literal
      : { ...literal, datatype: toName(datatype) };
  };
  const hidden = statementsNotIn(withSides, statements, allUnions).map(
    ([subject, predicate, object]) => [
      toObject(subject),
      toName(predicate.iri),
      toObject(object),
    ]
  );
  const newNodeIds = newNodes.map(({ id }) => id);
  const result = placeNodes(
    { ...withSides, rdf: addHidden(withSides, hidden) },
    newNodeIds
  );

  const disagreeing = new Set(
    added
      .filter(([subject, predicate]) => subject.iri && sides.has(predicate.iri))
      .map(([subject]) => subject.iri)
  );
  return {
    nodes: result.nodes,
    relationships: result.relationships,
    rdf: result.rdf,
    newNodeIds,
    newRelationshipIds: newRelationships.map(({ id }) => id),
    summary: {
      classes: newNodes.filter(({ layer }) => layer === ONTOLOGY).length,
      individuals: newNodes.filter(({ layer }) => layer === ASSETS).length,
      arrows: newRelationships.length,
      hidden: hidden.length,
      arrowLimitReached,
      warnings: disagreements(result).filter(({ property }) =>
        disagreeing.has(nameToIri(property, result.rdf).iri)
      ),
      renamedPrefixes,
    },
  };
};
