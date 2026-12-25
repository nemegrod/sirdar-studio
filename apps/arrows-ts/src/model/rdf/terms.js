import { nameForIri, nameToIri } from './names';
import { nodeItem, nodeToIri } from './nodeNames';

// The terms of hidden content and separate statements (LLD 5.10). A term names
// a thing in the way that keeps it right when the diagram changes.

// Graphs are never changed in place, so the result holds as long as the graph
const cachedNodes = new WeakMap();

// The nodes by id, and the first node with each IRI
const indexNodes = (graph) => {
  if (!cachedNodes.has(graph)) {
    const byId = new Map();
    const byIri = new Map();
    graph.nodes.forEach((node) => {
      const iri = nodeToIri(node, graph.rdf);
      byId.set(node.id, { node, iri });
      if (!byIri.has(iri)) {
        byIri.set(iri, node);
      }
    });
    cachedNodes.set(graph, { byId, byIri });
  }
  return cachedNodes.get(graph);
};

// Undefined for a blank node and a literal
export const termToIri = (term, graph) => {
  if (term.node !== undefined) {
    return indexNodes(graph).byId.get(term.node)?.iri;
  }
  return term.name !== undefined
    ? nameToIri(term.name, graph.rdf).iri
    : term.iri;
};

export const termForIri = (iri, graph) => {
  const node = indexNodes(graph).byIri.get(iri);
  if (node) {
    return { node: node.id };
  }
  const name = nameForIri(iri, graph.rdf);
  return name === null ? { iri } : { name };
};

// How a warning names the term: the text of a node, otherwise the name
export const termToText = (term, graph) => {
  if (term.node === undefined) {
    return term.name ?? nameForIri(term.iri, graph.rdf) ?? term.iri;
  }
  const { node } = indexNodes(graph).byId.get(term.node);
  const { id, kind, text } = nodeItem(node, graph.rdf);
  return text || `${kind} ${id}`;
};
