import { canvasText } from './nodeNames';

export const ONTOLOGY = 'ontology';
export const ASSETS = 'assets';

const typePredicate = 'rdf:type';

export const isTypeArrow = (from, to) => from.layer !== to.layer;

export const arrowLayer = (from, to) =>
  from.layer === ASSETS || to.layer === ASSETS ? ASSETS : ONTOLOGY;

const nodesById = (graph) =>
  new Map(graph.nodes.map((node) => [node.id, node]));

export const showLayers = (graph, shown) => {
  if (shown[ONTOLOGY] && shown[ASSETS]) {
    return graph;
  }

  const allNodes = nodesById(graph);
  const typeLabels = (individual) =>
    graph.relationships
      .filter(({ fromId, toId }) => {
        const to = allNodes.get(toId);
        return fromId === individual.id && to && isTypeArrow(individual, to);
      })
      .map(
        ({ toId }) =>
          canvasText(allNodes.get(toId), graph.rdf) || '(unnamed class)'
      );

  const nodes = graph.nodes
    .filter((node) => shown[node.layer])
    .map((node) =>
      node.layer === ASSETS ? { ...node, labels: typeLabels(node) } : node
    );
  const isShown = (nodeId) => shown[allNodes.get(nodeId)?.layer];
  return {
    ...graph,
    nodes,
    relationships: graph.relationships.filter(
      ({ fromId, toId }) => isShown(fromId) && isShown(toId)
    ),
  };
};

// Makes every arrow between a class and an individual one rdf:type arrow from
// the individual to the class. The same reference is returned if all are valid.
export const withValidTypeArrows = (graph) => {
  const nodes = nodesById(graph);
  const types = new Set();
  let changed = false;

  const relationships = [];
  for (const relationship of graph.relationships) {
    const from = nodes.get(relationship.fromId);
    const to = nodes.get(relationship.toId);
    if (!from || !to || !isTypeArrow(from, to)) {
      relationships.push(relationship);
      continue;
    }

    const [individual, aClass] =
      from.layer === ONTOLOGY ? [to, from] : [from, to];
    const key = JSON.stringify([individual.id, aClass.id]);
    if (types.has(key)) {
      changed = true;
      continue;
    }
    types.add(key);

    if (from === individual && relationship.type === typePredicate) {
      relationships.push(relationship);
    } else {
      changed = true;
      relationships.push({
        ...relationship,
        type: typePredicate,
        fromId: individual.id,
        toId: aClass.id,
      });
    }
  }

  return changed ? { ...graph, relationships } : graph;
};
