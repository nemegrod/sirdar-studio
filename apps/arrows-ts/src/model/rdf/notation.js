import { withClassTables } from './classTable';
import { nameToIri } from './names';
import { isEmptyDiagram } from './nodeNames';
import { maxTurtleBytes, numberText } from './turtleText';

export const LPG = 'LPG';
export const RDF = 'RDF';

export const isRdf = (graph) => graph.notation === RDF;

// Thrown before any action is dispatched. The cases and their values are in
// LLD 5.05, and refusalText gives the text for each.
export class ImportRefusal extends Error {
  constructor(refusalCase, values = {}) {
    super(`Import refused: ${refusalCase}`);
    this.name = 'ImportRefusal';
    this.case = refusalCase;
    this.values = values;
  }
}

export const refusalText = ({ case: refusalCase, values }, verb) => {
  const nothingDone =
    verb === 'paste' ? 'Nothing was pasted.' : 'Nothing was imported.';
  switch (refusalCase) {
    case 'other-notation':
      return (
        `This is an ${values.imported} diagram, and the open diagram is ${values.open}. ${nothingDone} ` +
        `Create an ${values.imported} diagram with New, then ${verb} into it.`
      );
    case 'prefix-conflict':
      return `The prefix “${values.prefix}” has another namespace in the open diagram. ${nothingDone}`;
    case 'unknown-notation':
      return `The notation “${values.notation}” is not known. ${nothingDone}`;
    case 'no-layer':
      return `A node has no layer, or one that is not known. ${nothingDone}`;
    case 'bad-base':
      return `The base IRI “${values.iri}” is not valid. ${nothingDone}`;
    case 'bad-prefix':
      return `The prefix “${values.prefix}” or its namespace is not valid. ${nothingDone}`;
    case 'bad-turtle':
      return `Line ${values.line && numberText(values.line)}: the text cannot be read as ${values.format}. ${nothingDone}`;
    case 'turtle-too-large':
      return `An RDF import can be at most ${maxTurtleBytes / 1024 / 1024} MB, and this is larger. ${nothingDone}`;
    case 'turtle-too-many-statements':
      return `An RDF import can have at most ${numberText(values.limit)} statements, and this has more. ${nothingDone}`;
    case 'turtle-into-lpg':
      return (
        `RDF data can only be imported into an RDF diagram. ${nothingDone} ` +
        `Create an RDF diagram with New, then ${verb} into it.`
      );
  }
};

const mergeRdf = (present, imported) => {
  const newPrefixes = imported.prefixes.filter(({ prefix, namespace }) => {
    const existing = present.prefixes.find((entry) => entry.prefix === prefix);
    if (existing && existing.namespace !== namespace) {
      throw new ImportRefusal('prefix-conflict', { prefix });
    }
    return !existing;
  });
  const merged = {
    ...present,
    prefixes: [...present.prefixes, ...newPrefixes],
  };

  const iriOf = ({ name }) => nameToIri(name, merged).iri;
  const presentIris = present.objectProperties.map(iriOf);
  const newSettings = imported.objectProperties.filter(
    (settings) => !presentIris.includes(iriOf(settings))
  );
  return {
    ...merged,
    objectProperties: [...present.objectProperties, ...newSettings],
  };
};

export const checkImport = (present, imported) => {
  if (isRdf(present) !== isRdf(imported)) {
    throw new ImportRefusal('other-notation', {
      imported: isRdf(imported) ? RDF : LPG,
      open: isRdf(present) ? RDF : LPG,
    });
  }
  if (!isRdf(present)) {
    return {};
  }
  return {
    rdf: isEmptyDiagram(present)
      ? // As the style, the tables stay those of the open diagram
        withClassTables(imported.rdf, present.rdf.classTables)
      : mergeRdf(present.rdf, imported.rdf),
  };
};
