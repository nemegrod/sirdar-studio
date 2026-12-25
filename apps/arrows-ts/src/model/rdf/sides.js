import { builtInPrefixes } from './names';

// What the domain and range statements in a file or in hidden content say (LLD
// 5.09). The statements have IRIs, as in LLD 5.10.

const [rdfPrefix, rdfsPrefix, owlPrefix] = builtInPrefixes;
const rdf = (name) => rdfPrefix.namespace + name;
const rdfs = (name) => rdfsPrefix.namespace + name;
const owl = (name) => owlPrefix.namespace + name;

const typeIri = rdf('type');
const nil = rdf('nil');

export const sides = new Map([
  [rdfs('domain'), 'domain'],
  [rdfs('range'), 'range'],
]);

const push = (map, key, value) => {
  if (!map.has(key)) {
    map.set(key, []);
  }
  map.get(key).push(value);
};

// The blank nodes that are unions of classes in a domain or range, with the IRIs
// of the classes and the statements that the union consists of. Every other blank
// node, also a list with the same class twice, is only kept as it is.
export const readUnions = (statements) => {
  const about = new Map();
  const uses = new Map();
  statements.forEach((statement) => {
    const [subject, , object] = statement;
    if (subject.blank !== undefined) {
      push(about, subject.blank, statement);
    }
    if (object.blank !== undefined) {
      uses.set(object.blank, (uses.get(object.blank) || 0) + 1);
    }
  });

  const readList = (start) => {
    const iris = [];
    const parts = [];
    let cell = start;
    while (cell.iri !== nil) {
      const found = about.get(cell.blank) || [];
      const member = found.find(([, { iri }]) => iri === rdf('first'));
      const next = found.find(([, { iri }]) => iri === rdf('rest'));
      if (
        uses.get(cell.blank) !== 1 ||
        found.length !== 2 ||
        !member ||
        !next ||
        member[2].iri === undefined
      ) {
        return null;
      }
      iris.push(member[2].iri);
      parts.push(...found);
      cell = next[2];
    }
    return { iris, parts };
  };

  const unions = new Map();
  statements.forEach(([subject, predicate, { blank }]) => {
    if (
      blank === undefined ||
      subject.iri === undefined ||
      !sides.has(predicate.iri) ||
      uses.get(blank) !== 1
    ) {
      return;
    }
    const found = about.get(blank) || [];
    const lists = found.filter(([, { iri }]) => iri === owl('unionOf'));
    const isOnlyUnion = found.every(
      ([, { iri }, object]) =>
        iri === owl('unionOf') ||
        (iri === typeIri && object.iri === owl('Class'))
    );
    const list = lists.length === 1 && isOnlyUnion && readList(lists[0][2]);
    if (
      list &&
      list.iris.length > 1 &&
      new Set(list.iris).size === list.iris.length
    ) {
      unions.set(blank, { iris: list.iris, parts: [...found, ...list.parts] });
    }
  });
  return unions;
};

// What a domain or range statement says, or null for any other statement and for
// one that names something else than classes or a datatype
export const readSide = ([subject, predicate, object], unions) => {
  const side = sides.get(predicate.iri);
  if (!side || subject.iri === undefined) {
    return null;
  }
  if (object.iri !== undefined) {
    return { property: subject.iri, side, iris: [object.iri], parts: [] };
  }
  const union = unions.get(object.blank);
  return union ? { property: subject.iri, side, ...union } : null;
};
