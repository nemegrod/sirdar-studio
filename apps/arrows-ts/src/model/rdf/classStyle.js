import { nodeStyleAttributes } from '../styling';
import { ASSETS, ONTOLOGY } from './layers';
import { isRdf } from './notation';

const nodeStyleKeys = new Set(nodeStyleAttributes);

const has = (style, key) => Object.prototype.hasOwnProperty.call(style, key);

const isTypeArrowBetween = (from, to) =>
  from?.layer === ASSETS && to?.layer === ONTOLOGY;

const settingsOf = (aClass) =>
  Object.keys(aClass.style).filter((key) => nodeStyleKeys.has(key));

// Graphs are never changed in place, so the result holds as long as the graph
const cachedTypes = new WeakMap();

// The nodes by id, and for each individual the class that counts, which is the
// end of its first type arrow, with the settings that it does not follow
const resolveTypes = (graph) => {
  if (!cachedTypes.has(graph)) {
    const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    const types = new Map();
    graph.relationships.forEach(({ fromId, toId, unfollowed = [] }) => {
      const aClass = nodes.get(toId);
      if (
        !types.has(fromId) &&
        isTypeArrowBetween(nodes.get(fromId), aClass)
      ) {
        types.set(fromId, { aClass, unfollowed });
      }
    });
    cachedTypes.set(graph, { nodes, types });
  }
  return cachedTypes.get(graph);
};

// Gives each individual the settings of its class that it does not have itself.
// The same reference is returned if no individual gets any.
export const withClassStyles = (graph) => {
  if (!isRdf(graph)) {
    return graph;
  }

  const { types } = resolveTypes(graph);
  let changed = false;
  const nodes = graph.nodes.map((node) => {
    const type = types.get(node.id);
    if (!type) {
      return node;
    }
    const { aClass, unfollowed } = type;
    const inherited = settingsOf(aClass).filter(
      (key) => !has(node.style, key) && !unfollowed.includes(key)
    );
    if (inherited.length === 0) {
      return node;
    }
    changed = true;
    return {
      ...node,
      style: {
        ...Object.fromEntries(inherited.map((key) => [key, aClass.style[key]])),
        ...node.style,
      },
    };
  });
  return changed ? { ...graph, nodes } : graph;
};

// Where a node gets a setting from. For an own setting, `class` is the class
// that would give it if the own setting were removed, which also ends an entry
// in `unfollowed`.
export const styleSource = (graph, nodeId, key) => {
  const { nodes, types } = resolveTypes(graph);
  const type = types.get(nodeId);
  const classSetsKey =
    !!type && nodeStyleKeys.has(key) && has(type.aClass.style, key);

  if (has(nodes.get(nodeId).style, key)) {
    return { from: 'own', ...(classSetsKey && { class: type.aClass }) };
  }
  return classSetsKey && !type.unfollowed.includes(key)
    ? { from: 'class', class: type.aClass, value: type.aClass.style[key] }
    : { from: 'diagram' };
};

// For a diagram from a version in which individuals did not follow their class:
// what the classes set now is not followed, so every individual looks as before
export const markUnfollowed = (graph) => {
  const { nodes } = resolveTypes(graph);
  return {
    ...graph,
    rdf: { ...graph.rdf, followsClassStyle: true },
    relationships: graph.relationships.map((relationship) => {
      const { unfollowed, ...rest } = relationship;
      const aClass = nodes.get(rest.toId);
      if (!isTypeArrowBetween(nodes.get(rest.fromId), aClass)) {
        return rest;
      }
      const keys = settingsOf(aClass);
      return keys.length > 0 ? { ...rest, unfollowed: keys } : rest;
    }),
  };
};

// Makes the type arrows from and to these nodes follow the setting again
export const followKey = (graph, nodeIds, key) => {
  let changed = false;
  const relationships = graph.relationships.map((relationship) => {
    const { unfollowed, ...rest } = relationship;
    if (
      !unfollowed?.includes(key) ||
      !(nodeIds.includes(rest.fromId) || nodeIds.includes(rest.toId))
    ) {
      return relationship;
    }
    changed = true;
    const remaining = unfollowed.filter((entry) => entry !== key);
    return remaining.length > 0 ? { ...rest, unfollowed: remaining } : rest;
  });
  return changed ? { ...graph, relationships } : graph;
};
