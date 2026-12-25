import { xsdString } from './literals';

// A search that has tried this many pairings of blank nodes gives up
const maxPairings = 10000;

const push = (map, key, value) => {
  if (!map.has(key)) {
    map.set(key, []);
  }
  map.get(key).push(value);
};

const termKey = ({ iri, blank, text, language, datatype }) => {
  if (blank !== undefined) {
    return null;
  }
  return iri !== undefined
    ? '<' + iri
    : JSON.stringify([
        text,
        language ? '@' + language.toLowerCase() : datatype || xsdString,
      ]);
};

// Collects the statements that have blank nodes. The nodes of `present` and
// `added` are different ones, also when they have the same label.
const collectBlankStatements = (side, statements) => {
  const written = new Set();
  return statements.flatMap((statement) => {
    const [subject, predicate, object] = statement;
    const ends = [subject, object].map((term) =>
      term.blank === undefined ? termKey(term) : side + term.blank
    );
    const result = {
      statement,
      subject: ends[0],
      predicate: predicate.iri,
      object: ends[1],
      hasBlankSubject: subject.blank !== undefined,
      hasBlankObject: object.blank !== undefined,
    };
    const key = statementKey(result);
    if (written.has(key)) {
      return [];
    }
    written.add(key);
    return [result];
  });
};

const statementKey = ({ subject, predicate, object }) =>
  JSON.stringify([subject, predicate, object]);

// For each blank node its statements, and the blank node at the other end
const collectEdges = (statements) => {
  const edges = new Map();
  statements.forEach((entry) => {
    const { subject, predicate, object } = entry;
    if (entry.hasBlankSubject) {
      push(edges, subject, {
        entry,
        text: JSON.stringify(['>', predicate, entry.hasBlankObject || object]),
        neighbour: entry.hasBlankObject ? object : null,
      });
    }
    if (entry.hasBlankObject) {
      push(edges, object, {
        entry,
        text: JSON.stringify([
          '<',
          predicate,
          entry.hasBlankSubject || subject,
        ]),
        neighbour: entry.hasBlankSubject ? subject : null,
      });
    }
  });
  return edges;
};

// Gives blank nodes with the same surroundings the same colour. A node is looked
// at again only when a neighbour has got another colour, so that a long list
// does not take a round over all its members for each of them.
const colourBlanks = (edges) => {
  const colours = new Map([...edges.keys()].map((blank) => [blank, 0]));
  const sizes = [edges.size];
  const signatures = new Map();
  let changed = new Set(edges.keys());

  while (changed.size > 0) {
    const regrouped = new Map();
    changed.forEach((blank) => {
      const signature = JSON.stringify(
        edges
          .get(blank)
          .map(({ text, neighbour }) =>
            neighbour === null ? text : text + colours.get(neighbour)
          )
          .sort()
      );
      if (signature === signatures.get(blank)) {
        return;
      }
      signatures.set(blank, signature);
      const colour = colours.get(blank);
      if (!regrouped.has(colour)) {
        regrouped.set(colour, new Map());
      }
      push(regrouped.get(colour), signature, blank);
    });

    changed = new Set();
    regrouped.forEach((bySignature, colour) => {
      const parts = [...bySignature.values()];
      const moved = parts.reduce((sum, part) => sum + part.length, 0);
      if (moved === sizes[colour]) {
        // No node stays, so one part keeps the colour
        parts.shift();
      }
      parts.forEach((part) => {
        sizes[colour] -= part.length;
        const newColour = sizes.push(part.length) - 1;
        part.forEach((blank) => colours.set(blank, newColour));
      });
      parts.flat().forEach((blank) =>
        edges.get(blank).forEach(({ neighbour }) => {
          if (neighbour !== null) {
            changed.add(neighbour);
          }
        })
      );
    });
  }
  return colours;
};

// The blank nodes that hang together, with their statements
const collectGroups = (edges, colours) => {
  const grouped = new Set();
  const groups = [];
  edges.forEach((unused, first) => {
    if (grouped.has(first)) {
      return;
    }
    grouped.add(first);
    const blanks = [first];
    const entries = new Set();
    for (let i = 0; i < blanks.length; i++) {
      edges.get(blanks[i]).forEach(({ entry, neighbour }) => {
        entries.add(entry);
        if (neighbour !== null && !grouped.has(neighbour)) {
          grouped.add(neighbour);
          blanks.push(neighbour);
        }
      });
    }
    const blankColours = blanks.map((blank) => colours.get(blank));
    groups.push({
      blanks,
      entries,
      key: blankColours.sort((a, b) => a - b).join(' ') + '/' + entries.size,
    });
  });
  return groups;
};

// Whether the blank nodes of `added` can be paired with those of `present` so
// that all statements are the same. `search.tries` counts the pairings where
// there was a choice.
const hasSameStructure = (added, present, edges, colours, search) => {
  const partners = new Map();
  present.blanks.forEach((blank) => push(partners, colours.get(blank), blank));
  const partnersOf = (blank) => partners.get(colours.get(blank));
  const presentKeys = new Set([...present.entries].map(statementKey));

  // The nodes without a choice come first
  const order = [
    ...added.blanks.filter((blank) => partnersOf(blank).length === 1),
    ...added.blanks.filter((blank) => partnersOf(blank).length > 1),
  ];
  const paired = new Map();
  const used = new Set();
  const fits = (blank) =>
    edges.get(blank).every(({ entry }) => {
      const subject = entry.hasBlankSubject
        ? paired.get(entry.subject)
        : entry.subject;
      const object = entry.hasBlankObject
        ? paired.get(entry.object)
        : entry.object;
      return (
        subject === undefined ||
        object === undefined ||
        presentKeys.has(statementKey({ ...entry, subject, object }))
      );
    });

  // A loop and not a recursion, since a group can have thousands of nodes
  const nextPartner = order.map(() => 0);
  let position = 0;
  while (position < order.length) {
    const blank = order[position];
    used.delete(paired.get(blank));
    paired.delete(blank);

    const candidates = partnersOf(blank);
    let isPaired = false;
    while (!isPaired && nextPartner[position] < candidates.length) {
      const partner = candidates[nextPartner[position]++];
      if (used.has(partner)) {
        continue;
      }
      if (candidates.length > 1 && ++search.tries > maxPairings) {
        return false;
      }
      paired.set(blank, partner);
      isPaired = fits(blank);
      if (isPaired) {
        used.add(partner);
      } else {
        paired.delete(blank);
      }
    }

    if (isPaired) {
      position++;
    } else {
      nextPartner[position] = 0;
      position--;
      if (position < 0) {
        return false;
      }
    }
  }
  return true;
};

// The statements of `added` that `present` does not have, each once (LLD 5.10).
// A statement is [subject, predicate, object], where a term is {iri}, {blank}
// or {text, language?, datatype?} with the IRI of the datatype. Statements with
// blank nodes are compared in groups that hang together, by their structure. If
// that cannot be decided, the group counts as missing, so that nothing is lost.
export const missingFrom = (present, added) => {
  const hasBlank = ([subject, , object]) =>
    subject.blank !== undefined || object.blank !== undefined;
  const plainKey = ([subject, predicate, object]) =>
    JSON.stringify([termKey(subject), predicate.iri, termKey(object)]);

  const plainKeys = new Set(
    present.filter((statement) => !hasBlank(statement)).map(plainKey)
  );
  const missing = new Set();
  added
    .filter((statement) => !hasBlank(statement))
    .forEach((statement) => {
      const key = plainKey(statement);
      if (!plainKeys.has(key)) {
        plainKeys.add(key);
        missing.add(statement);
      }
    });

  const addedEntries = collectBlankStatements('+', added.filter(hasBlank));
  const presentEntries = collectBlankStatements('-', present.filter(hasBlank));
  if (presentEntries.length === 0) {
    addedEntries.forEach(({ statement }) => missing.add(statement));
  } else if (addedEntries.length > 0) {
    const presentEdges = collectEdges(presentEntries);
    const addedEdges = collectEdges(addedEntries);
    const edges = new Map([...presentEdges, ...addedEdges]);
    const colours = colourBlanks(edges);

    const unused = new Map();
    collectGroups(presentEdges, colours).forEach((group) =>
      push(unused, group.key, group)
    );
    collectGroups(addedEdges, colours).forEach((group) => {
      const candidates = unused.get(group.key) || [];
      const search = { tries: 0 };
      const index = candidates.findIndex(
        (candidate) =>
          search.tries <= maxPairings &&
          hasSameStructure(group, candidate, edges, colours, search)
      );
      if (index !== -1) {
        // The last one takes its place, since there can be very many alike
        candidates[index] = candidates[candidates.length - 1];
        candidates.pop();
      } else {
        group.entries.forEach(({ statement }) => missing.add(statement));
      }
    });
  }

  return added.filter((statement) => missing.has(statement));
};
