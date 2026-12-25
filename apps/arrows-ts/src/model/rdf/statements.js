import { disagreements, domainRangeStatements } from './domainRange';
import { shownHidden } from './hidden';
import { ASSETS, ONTOLOGY } from './layers';
import {
  isLinkKey,
  isTextKey,
  parseLiteral,
  rangeOf,
  rdfsLabel as label,
  xsdString,
} from './literals';
import { missingFrom } from './matching';
import { isReserved, labelFor, nameToIri } from './names';
import { labelsOf, nodeItem, nodeName, nodeToIri } from './nodeNames';
import {
  axiomNames,
  collectPredicates,
  getPropertySettings,
  resolveArrows,
  sameAsName,
  typesByIndividual,
} from './predicates';
import { warningCases } from './warnings';

// The constants are written with built-in prefixes, which need no table
const builtIn = (name) => nameToIri(name, { baseIri: '', prefixes: [] }).iri;

const type = builtIn('rdf:type');
const axioms = axiomNames.map(builtIn);
const sameAs = builtIn(sameAsName);
const flagTypes = [
  ['functional', builtIn('owl:FunctionalProperty')],
  ['transitive', builtIn('owl:TransitiveProperty')],
  ['symmetric', builtIn('owl:SymmetricProperty')],
];
const referencePredicates = [
  ['subPropertyOf', builtIn('rdfs:subPropertyOf')],
  ['inverseOf', builtIn('owl:inverseOf')],
];
// The only setting that counts for a datatype property (LLD 5.13)
const datatypeReferences = referencePredicates.filter(
  ([reference]) => reference === 'subPropertyOf'
);

const kindOrder = [
  'class',
  'individual',
  'object property',
  'datatype property',
];

const createSubjects = () => {
  const subjects = new Map();
  const written = new Set();
  return {
    // `subject` is an IRI, or {blank}
    add: (subject, predicate, object) => {
      const { blank } = subject;
      const id = blank === undefined ? subject : '_:' + blank;
      const key = JSON.stringify([
        id,
        predicate,
        object.iri,
        object.literal,
        object.language?.toLowerCase(),
        object.datatype,
        object.union,
        object.blank,
      ]);
      if (written.has(key)) {
        return;
      }
      written.add(key);
      if (!subjects.has(id)) {
        subjects.set(id, {
          ...(blank === undefined ? { iri: subject } : { blank }),
          statements: [],
        });
      }
      subjects.get(id).statements.push({ predicate, object });
    },
    list: () => [...subjects.values()],
  };
};

const createWarnings = () => {
  const byKey = new Map();
  return {
    // `key` tells what the warning is about, so that it is given only once
    add: (warning, key) => byKey.set(JSON.stringify(key), warning),
    list: () =>
      warningCases.flatMap((warningCase) =>
        [...byKey.values()].filter((warning) => warning.case === warningCase)
      ),
  };
};

// The nodes with neither label, IRI, properties nor arrows, which are left out
const findEmptyNodes = (graph, arrows) => {
  const linked = new Set(arrows.flatMap(({ from, to }) => [from, to]));
  return new Set(
    graph.nodes.filter(
      (node) =>
        nodeName(node, graph.rdf).trim() === '' &&
        Object.keys(node.properties).length === 0 &&
        !linked.has(node)
    )
  );
};

// The properties of the nodes in one layer. `iri` is null for an empty key.
const collectKeys = (graph, layer) =>
  graph.nodes
    .filter((node) => node.layer === layer)
    .flatMap((node) =>
      Object.entries(node.properties).map(([key, value]) => {
        const name = key.trim();
        const { iri } = nameToIri(name, graph.rdf);
        const isText = isTextKey(iri);
        const isLink = isLinkKey(iri);
        const isLeftOut =
          iri === null || (isReserved(iri) && !isText && !isLink);
        return {
          node,
          nodeIri: nodeToIri(node, graph.rdf),
          name,
          value,
          iri,
          isText,
          isLink,
          isProperty: !isLeftOut && !isText && !isLink,
          isLeftOut,
        };
      })
    );

const collectDatatypeProperties = (classKeys, rdf) => {
  const properties = new Map();
  classKeys
    .filter(({ isProperty }) => isProperty)
    .forEach(({ iri, name, nodeIri, value }) => {
      if (!properties.has(iri)) {
        properties.set(iri, {
          iri,
          names: new Set(),
          rangesByClass: new Map(),
          ranges: new Set(),
        });
      }
      const property = properties.get(iri);
      property.names.add(name);
      const range = rangeOf(value, rdf);
      if (range) {
        if (!property.rangesByClass.has(nodeIri)) {
          property.rangesByClass.set(nodeIri, []);
        }
        property.rangesByClass.get(nodeIri).push(range);
        property.ranges.add(range);
      }
    });
  return properties;
};

// The datatype that the ontology gives a plain value on an individual with these
// types, or null if no range applies (FR-016(h))
const inferDatatype = (property, types = new Set()) => {
  if (!property) {
    return null;
  }
  const fromTypes = new Set(
    [...types].flatMap((classIri) => property.rangesByClass.get(classIri) || [])
  );
  const candidates = fromTypes.size > 0 ? fromTypes : property.ranges;
  return candidates.size === 1 ? [...candidates][0] : null;
};

// Which datatype the ontology gives a plain value of a property on an individual,
// both given by IRI, or null. This is for asking many times.
export const inferredDatatypes = (graph) => {
  const { rdf } = graph;
  const properties = collectDatatypeProperties(
    collectKeys(graph, ONTOLOGY),
    rdf
  );
  const types = typesByIndividual(resolveArrows(graph), rdf);
  return (nodeIri, propertyIri) =>
    inferDatatype(properties.get(propertyIri), types.get(nodeIri));
};

// Adds plain statements, such as hidden content, to subjects for `writeTurtle`
export const subjectsOfPlain = (statements, subjects = createSubjects()) => {
  statements.forEach(([subject, predicate, object]) => {
    const { text, language, datatype } = object;
    subjects.add(
      subject.iri ?? subject,
      predicate.iri,
      text === undefined
        ? object
        : {
            literal: text,
            ...(language ? { language } : { datatype: datatype || xsdString }),
          }
    );
  });
  return subjects;
};

const oneOrUnion = (iris, of) =>
  iris.length === 1 ? { iri: iris[0] } : { union: iris, of };

// The statements of `diagramToStatements` one by one, in the form that
// `missingFrom` compares. A union becomes a blank node with a list; its labels
// have a character that the labels of hidden content do not have.
export const asPlainStatements = (subjects) => {
  const statements = [];
  const add = (subject, predicate, object) =>
    statements.push([subject, { iri: predicate }, object]);
  let unions = 0;
  subjects.forEach(({ iri, blank, statements }) => {
    const subject = blank === undefined ? { iri } : { blank };
    statements.forEach(({ predicate, object }) => {
      if (object.union) {
        const label = `union-${unions++}`;
        add(subject, predicate, { blank: label });
        add({ blank: label }, type, { iri: object.of });
        add({ blank: label }, builtIn('owl:unionOf'), { blank: label + '-0' });
        object.union.forEach((member, i) => {
          const cell = { blank: `${label}-${i}` };
          add(cell, builtIn('rdf:first'), { iri: member });
          add(
            cell,
            builtIn('rdf:rest'),
            i + 1 < object.union.length
              ? { blank: `${label}-${i + 1}` }
              : { iri: builtIn('rdf:nil') }
          );
        });
      } else if (object.literal !== undefined) {
        const { literal: text, language, datatype } = object;
        add(subject, predicate, { text, language, datatype });
      } else {
        add(subject, predicate, object);
      }
    });
  });
  return statements;
};

export const diagramToStatements = (graph, shown) => {
  const { rdf } = graph;
  const subjects = createSubjects();
  const warnings = createWarnings();

  const arrows = resolveArrows(graph).map((arrow) => ({
    ...arrow,
    fromIri: nodeToIri(arrow.from, rdf),
    toIri: nodeToIri(arrow.to, rdf),
    iri: nameToIri(arrow.name, rdf).iri,
  }));
  const objectProperties = collectPredicates(arrows, 'classes', rdf);
  const classKeys = collectKeys(graph, ONTOLOGY);
  const individualKeys = collectKeys(graph, ASSETS);
  const datatypeProperties = collectDatatypeProperties(classKeys, rdf);
  const emptyNodes = findEmptyNodes(graph, arrows);

  const declareNodes = (layer, declaredType) =>
    graph.nodes
      .filter((node) => node.layer === layer && !emptyNodes.has(node))
      .forEach((node) => {
        const iri = nodeToIri(node, rdf);
        subjects.add(iri, type, { iri: declaredType });
        // The further labels are written with the other properties
        const [first] = labelsOf(node, rdf);
        if (first) {
          const { text, language } = first;
          subjects.add(iri, label, {
            literal: text,
            ...(language ? { language } : { datatype: xsdString }),
          });
        }
      });

  const addLink = ({ nodeIri, iri, value }) => {
    const object = nameToIri(String(value ?? ''), rdf).iri;
    if (object !== null) {
      subjects.add(nodeIri, iri, { iri: object });
    }
  };

  const addLiteral = ({ nodeIri, iri, value }, plainDatatype) => {
    const { literal, language, datatype } = parseLiteral(value, rdf);
    subjects.add(
      nodeIri,
      iri,
      language
        ? { literal, language }
        : { literal, datatype: datatype || plainDatatype }
    );
  };

  // An IRI that is used both as an object property and as a datatype property
  // still gets one label, one domain and one range, since several domains or
  // ranges mean the intersection. Only imported statements that disagree are
  // written apart (FR-023).
  const declareProperty = (iri, declaredType) => {
    const objectProperty = objectProperties.get(iri);
    const datatypeProperty = datatypeProperties.get(iri);
    const addSide = (side, predicate, of) =>
      domainRangeStatements(graph, iri, side).forEach((statement) =>
        subjects.add(
          iri,
          builtIn(predicate),
          oneOrUnion(
            statement.map((member) => member.iri),
            builtIn(of)
          )
        )
      );

    subjects.add(iri, type, { iri: declaredType });
    const text = labelFor(
      [...(objectProperty?.names || []), ...(datatypeProperty?.names || [])],
      rdf
    );
    if (text) {
      subjects.add(iri, label, { literal: text, datatype: xsdString });
    }
    addSide('domain', 'rdfs:domain', 'owl:Class');
    addSide(
      'range',
      'rdfs:range',
      objectProperty ? 'owl:Class' : 'rdfs:Datatype'
    );
  };

  const addReferences = (property, references) => {
    const settings = getPropertySettings(graph, [...property.names][0]);
    references.forEach(([reference, predicate]) => {
      const { iri } = nameToIri(settings[reference], rdf);
      if (iri !== null && !isReserved(iri)) {
        subjects.add(property.iri, predicate, { iri });
      }
    });
  };

  const addSettings = (property) => {
    const settings = getPropertySettings(graph, [...property.names][0]);
    flagTypes
      .filter(([flag]) => settings[flag])
      .forEach(([, iri]) => subjects.add(property.iri, type, { iri }));
    addReferences(property, referencePredicates);
  };

  if (shown[ONTOLOGY]) {
    declareNodes(ONTOLOGY, builtIn('owl:Class'));
    classKeys.forEach((key) => {
      if (key.isText) {
        addLiteral(key, xsdString);
      } else if (key.isLink) {
        addLink(key);
      }
    });
    arrows
      .filter(({ kind, iri }) => kind === 'classes' && axioms.includes(iri))
      .forEach(({ fromIri, iri, toIri }) =>
        subjects.add(fromIri, iri, { iri: toIri })
      );
    objectProperties.forEach((property) => {
      declareProperty(property.iri, builtIn('owl:ObjectProperty'));
      addSettings(property);
    });
    datatypeProperties.forEach((property) => {
      declareProperty(property.iri, builtIn('owl:DatatypeProperty'));
      addReferences(property, datatypeReferences);
    });
  }

  if (shown[ASSETS]) {
    declareNodes(ASSETS, builtIn('owl:NamedIndividual'));
    arrows
      .filter(({ kind }) => kind === 'type')
      .forEach(({ fromIri, toIri }) =>
        subjects.add(fromIri, type, { iri: toIri })
      );
    arrows
      .filter(
        ({ kind, iri }) =>
          kind === 'individuals' &&
          iri !== null &&
          (iri === sameAs || !isReserved(iri))
      )
      .forEach(({ fromIri, iri, toIri }) =>
        subjects.add(fromIri, iri, { iri: toIri })
      );
    const types = typesByIndividual(arrows, rdf);
    individualKeys
      .filter(({ isLeftOut }) => !isLeftOut)
      .forEach((key) =>
        key.isLink
          ? addLink(key)
          : addLiteral(
              key,
              inferDatatype(
                datatypeProperties.get(key.iri),
                types.get(key.nodeIri)
              ) ?? xsdString
            )
      );
  }

  const hidden = shownHidden(graph, shown);
  if (hidden.length > 0) {
    subjectsOfPlain(
      missingFrom(asPlainStatements(subjects.list()), hidden),
      subjects
    );
  }

  addWarnings(graph, shown, warnings, {
    arrows,
    keys: [
      ...(shown[ONTOLOGY] ? classKeys : []),
      ...(shown[ASSETS] ? individualKeys : []),
    ],
    objectProperties,
    datatypeProperties,
    emptyNodes,
  });

  return { subjects: subjects.list(), warnings: warnings.list() };
};

const addWarnings = (
  graph,
  shown,
  warnings,
  { arrows, keys, objectProperties, datatypeProperties, emptyNodes }
) => {
  const { rdf } = graph;
  const toItem = (node) => nodeItem(node, rdf);
  if (shown[ONTOLOGY]) {
    disagreements(graph).forEach((warning, i) =>
      warnings.add(warning, ['disagreement', i])
    );
  }

  const nodes = graph.nodes.filter(({ layer }) => shown[layer]);
  const shownArrows = arrows.filter(
    ({ kind }) => shown[kind === 'classes' ? ONTOLOGY : ASSETS]
  );

  const checkPrefix = (node, name) => {
    if (nameToIri(name, rdf).unknownPrefix) {
      const text = name.trim();
      warnings.add(
        { case: 'unknown-prefix', items: [toItem(node)], name: text },
        ['unknown-prefix', node.id, text]
      );
    }
  };

  const kindsByIri = new Map();
  const addKind = (iri, kind) => {
    if (!kindsByIri.has(iri)) {
      kindsByIri.set(iri, new Set());
    }
    kindsByIri.get(iri).add(kind);
  };

  const nodesByIri = new Map();
  nodes.forEach((node) => {
    if (emptyNodes.has(node)) {
      warnings.add({ case: 'empty-node', items: [toItem(node)] }, [
        'empty-node',
        node.id,
      ]);
      return;
    }
    const iri = nodeToIri(node, rdf);
    nodesByIri.set(iri, [...(nodesByIri.get(iri) || []), node]);
    addKind(iri, node.layer === ONTOLOGY ? 'class' : 'individual');
    checkPrefix(node, nodeName(node, rdf));
    if (nodeName(node, rdf).trim() === '') {
      warnings.add({ case: 'no-name', items: [toItem(node)] }, [
        'no-name',
        node.id,
      ]);
    }
  });
  nodesByIri.forEach((sameNodes, iri) => {
    if (sameNodes.length > 1) {
      warnings.add({ case: 'same-iri', items: sameNodes.map(toItem), iri }, [
        'same-iri',
        iri,
      ]);
    }
  });

  shownArrows.forEach(({ id, kind, from, to, name, iri, toIri }) => {
    if (kind === 'type') {
      addKind(toIri, 'class');
      return;
    }
    const items = [toItem(from), toItem(to)];
    if (iri === null) {
      warnings.add({ case: 'no-predicate', items }, ['no-predicate', id]);
      return;
    }
    const isAllowed =
      kind === 'classes' ? axioms.includes(iri) : iri === sameAs;
    if (isReserved(iri)) {
      if (!isAllowed) {
        warnings.add({ case: 'reserved-predicate', items, name }, [
          'reserved-predicate',
          id,
        ]);
      }
      return;
    }
    checkPrefix(from, name);
    addKind(iri, 'object property');
  });

  if (shown[ONTOLOGY]) {
    const checkReferences = ({ iri: propertyIri, names }, references, kind) => {
      const [property] = names;
      const settings = getPropertySettings(graph, property);
      references.forEach(([setting]) => {
        const name = settings[setting];
        const { iri, unknownPrefix } = nameToIri(name, rdf);
        const addWarning = (warningCase) =>
          warnings.add(
            { case: warningCase, items: [], property, setting, name },
            [warningCase, propertyIri, setting]
          );
        if (iri === null) {
          return;
        }
        if (isReserved(iri)) {
          addWarning('reserved-setting');
          return;
        }
        addKind(iri, kind);
        if (unknownPrefix) {
          addWarning('unknown-prefix-setting');
        }
      });
    };
    objectProperties.forEach((property) =>
      checkReferences(property, referencePredicates, 'object property')
    );
    datatypeProperties.forEach((property) => {
      if (!objectProperties.has(property.iri)) {
        checkReferences(property, datatypeReferences, 'datatype property');
      }
    });
  }

  keys.forEach((key) => {
    const { node, name, value, iri } = key;
    const items = [toItem(node)];
    if (iri === null) {
      warnings.add({ case: 'no-key', items }, ['no-key', node.id]);
      return;
    }
    if (key.isLeftOut) {
      warnings.add({ case: 'reserved-key', items, name }, [
        'reserved-key',
        node.id,
        name,
      ]);
      return;
    }
    checkPrefix(node, name);
    if (key.isLink) {
      checkPrefix(node, String(value ?? ''));
      return;
    }
    if (key.isProperty) {
      addKind(iri, 'datatype property');
    }
    if (key.isProperty && node.layer === ONTOLOGY) {
      const text = String(value ?? '').trim();
      if (text !== '' && !rangeOf(text, rdf)) {
        warnings.add({ case: 'no-range', items, name, value: text }, [
          'no-range',
          node.id,
          name,
          text,
        ]);
      }
    } else {
      const { literal, datatypeName, isUnusable } = parseLiteral(value, rdf);
      if (isUnusable) {
        warnings.add(
          {
            case: 'unusable-datatype',
            items,
            name,
            datatype: datatypeName,
            value: literal,
          },
          ['unusable-datatype', node.id, name, literal]
        );
      }
    }
  });

  kindsByIri.forEach((kinds, iri) => {
    if (kinds.size > 1) {
      const items = (nodesByIri.get(iri) || []).map(toItem);
      warnings.add(
        {
          case: 'several-kinds',
          items,
          iri,
          kinds: kindOrder.filter((kind) => kinds.has(kind)),
        },
        ['several-kinds', iri]
      );
    }
  });
};
