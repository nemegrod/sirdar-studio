import {
  addDomainRange,
  domainRangeStatements,
  statementsInUse,
  statesDomainRange,
} from './domainRange';
import {
  addHidden,
  mapNodeIds,
  toPlainStatements,
  withContent,
} from './hidden';
import { ASSETS, ONTOLOGY } from './layers';
import { missingFrom } from './matching';
import { nameToIri } from './names';
import { asPlainStatements, diagramToStatements } from './statements';
import { termForIri, termToIri } from './terms';

const allLayers = { [ONTOLOGY]: true, [ASSETS]: true };

// The statements of the file for a property and side, as lists of terms. Where the
// open diagram shows the property, they are taken as the file uses them. What was
// only drawn in the file is not given: it joins the first statement, as the arrows
// that the user draws do.
const statementsToAdd = (before, file, propertyIri, side) => {
  if (domainRangeStatements(before, propertyIri, side).length === 0) {
    return file.rdf.domainRange
      .filter(
        (entry) =>
          entry.side === side &&
          nameToIri(entry.property, file.rdf).iri === propertyIri
      )
      .flatMap(({ statements }) => statements);
  }
  return statementsInUse(file, propertyIri, side)
    .filter(
      ({ stored }) =>
        stored.length > 0 &&
        !statesDomainRange(
          before,
          propertyIri,
          side,
          stored.map(({ iri }) => iri)
        )
    )
    .map(({ used }) => used.map(({ term }) => term));
};

// The `rdf` part after an import of arrows JSON: `rdf` with the hidden content and
// the separate statements of both diagrams (LLD 5.10).
//   present    the open diagram
//   imported   the nodes and relationships of the file with their new ids, and
//              its own `rdf` with the old ids
//   rdf        the base IRI, prefixes and settings after the import
export const withImportedContent = (present, imported, rdf, nodeIdMap) => {
  const ownRdf = withContent(rdf, present.rdf);
  const before = { ...present, rdf: ownRdf };
  const content = mapNodeIds(imported.rdf, nodeIdMap);
  const file = {
    ...imported,
    rdf: { ...content, baseIri: rdf.baseIri, prefixes: rdf.prefixes },
  };
  const after = {
    ...before,
    nodes: [...present.nodes, ...imported.nodes],
    relationships: [...present.relationships, ...imported.relationships],
  };

  let result = ownRdf;
  if (content.hidden) {
    const plain = toPlainStatements(after, content.hidden);
    const missing = new Set(
      missingFrom(
        asPlainStatements(diagramToStatements(before, allLayers).subjects),
        plain
      )
    );
    // A name that is a node in the open diagram follows that node from now on
    const toNode = (term) => {
      const iri = term.node === undefined && termToIri(term, before);
      const known = iri ? termForIri(iri, before) : term;
      return known.node === undefined ? term : known;
    };
    result = addHidden(
      after,
      content.hidden
        .filter((statement, i) => missing.has(plain[i]))
        .map(([subject, predicate, object]) => [
          toNode(subject),
          predicate,
          toNode(object),
        ])
    );
  }
  (content.domainRange || []).forEach(({ property, side }) => {
    const { iri } = nameToIri(property, rdf);
    result = addDomainRange(
      { ...after, rdf: result },
      property,
      side,
      statementsToAdd(before, file, iri, side),
      before
    );
  });
  return result;
};
