import {Point} from "../model/Point";
import {completeWithDefaults} from "../model/styling";
import {defaultBaseIri, emptyGraph} from "../model/Graph";
import {ImportRefusal, isRdf, LPG, RDF} from "../model/rdf/notation";
import {ASSETS, ONTOLOGY, withValidTypeArrows} from "../model/rdf/layers";
import {markUnfollowed} from "../model/rdf/classStyle";
import {withContent} from "../model/rdf/hidden";
import {isLanguageTag} from "../model/rdf/literals";
import {builtInPrefixes} from "../model/rdf/names";
import {withNodeLabels} from "../model/rdf/nodeNames";
import {validateNamespace, validatePrefix} from "../model/rdf/namespaces";

const readPrefixes = (entries) => {
  const prefixes = []
  entries.forEach(entry => {
    const {prefix, namespace} = entry || {}
    if (builtInPrefixes.some(builtIn => builtIn.prefix === prefix && builtIn.namespace === namespace)) return
    if (validatePrefix(prefix, {prefixes}) || validateNamespace(namespace)) {
      throw new ImportRefusal('bad-prefix', {prefix: prefix ?? ''})
    }
    prefixes.push({prefix, namespace})
  })
  return prefixes
}

// A part that is not a list, or a setting that is not text, is read as empty
const asList = (value) => Array.isArray(value) ? value : []
const asText = (value) => typeof value === 'string' ? value : ''

const readUnfollowed = ({unfollowed}) =>
  Array.isArray(unfollowed) && unfollowed.length > 0 && unfollowed.every(key => typeof key === 'string')
    ? {unfollowed}
    : {}

// The name of a node, beside its caption (LLD 5.13)
const readNameFields = ({iri, language, nameOnly}) => {
  const hasIri = asText(iri).trim() !== ''
  return {
    ...(hasIri && {iri}),
    ...(isLanguageTag(language) && {language}),
    ...(nameOnly === true && !hasIri && {nameOnly})
  }
}

// The terms in hidden content and separate statements (LLD 4.2). Each reader gives null for a
// value in another form. Labels and language tags must be possible in Turtle.
const readName = (term) => {
  if (asText(term?.name).trim()) return {name: term.name}
  return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(asText(term?.iri)) ? {iri: term.iri} : null
}

const readClass = (term, nodeIds) => nodeIds.has(term?.node) ? {node: term.node} : readName(term)

const readSubject = (term, nodeIds) =>
  /^[A-Za-z0-9]+$/.test(asText(term?.blank)) ? {blank: term.blank} : readClass(term, nodeIds)

const readTerm = (term, nodeIds) => {
  if (typeof term?.text !== 'string') return readSubject(term, nodeIds)
  const {text, language, datatype} = term
  if (language !== undefined) {
    return /^[A-Za-z]+(-[A-Za-z0-9]+)*$/.test(asText(language)) ? {text, language} : null
  }
  if (datatype === undefined) return {text}
  const name = readName(datatype)
  return name && {text, datatype: name}
}

const readHidden = (entries, nodeIds) => entries
  .filter(entry => Array.isArray(entry) && entry.length === 3)
  .map(([subject, predicate, object]) =>
    [readSubject(subject, nodeIds), readName(predicate), readTerm(object, nodeIds)])
  .filter(statement => statement.every(term => term))

const readDomainRange = (entries, nodeIds) => entries
  .filter(entry => asText(entry?.property).trim() && ['domain', 'range'].includes(entry.side))
  .map(({property, side, statements}) => ({
    property,
    side,
    statements: asList(statements)
      .map(statement => asList(statement).map(term => readClass(term, nodeIds)).filter(term => term))
      .filter(statement => statement.length > 0)
  }))
  .filter(({statements}) => statements.length > 0)

const readRdf = ({
  baseIri = defaultBaseIri, prefixes, objectProperties, followsClassStyle, nodeLabels, classTables, hidden, domainRange
}, nodeIds) => {
  if (validateNamespace(baseIri)) {
    throw new ImportRefusal('bad-base', {iri: baseIri})
  }
  return withContent({
    baseIri,
    prefixes: readPrefixes(asList(prefixes)),
    objectProperties: asList(objectProperties)
      .filter(entry => asText(entry?.name))
      .map(entry => ({
        name: entry.name,
        functional: !!entry.functional,
        transitive: !!entry.transitive,
        symmetric: !!entry.symmetric,
        subPropertyOf: asText(entry.subPropertyOf),
        inverseOf: asText(entry.inverseOf)
      })),
    ...(followsClassStyle === true && {followsClassStyle}),
    ...(nodeLabels === true && {nodeLabels}),
    ...(classTables === true && {classTables})
  }, {
    hidden: readHidden(asList(hidden), nodeIds),
    domainRange: readDomainRange(asList(domainRange), nodeIds)
  })
}

const toRdfGraph = (graph, file) => {
  const layers = file.nodes.map(node => node.layer)
  if (layers.some(layer => layer !== ONTOLOGY && layer !== ASSETS)) {
    throw new ImportRefusal('no-layer')
  }
  const layerOf = new Map(graph.nodes.map((node, i) => [node.id, layers[i]]))
  const rdfGraph = withValidTypeArrows({
    notation: RDF,
    rdf: readRdf(file.rdf || {}, new Set(layerOf.keys())),
    nodes: graph.nodes.map((node, i) => ({
      ...node,
      labels: [],
      layer: layers[i],
      ...readNameFields(file.nodes[i])
    })),
    relationships: graph.relationships.map(({unfollowed, ...relationship}) => ({
      ...relationship,
      properties: {},
      // Only a type arrow has the list
      ...(unfollowed && layerOf.get(relationship.fromId) !== layerOf.get(relationship.toId) && {unfollowed})
    })),
    style: graph.style
  })
  // The parts that a diagram from an earlier version does not have
  const styledGraph = rdfGraph.rdf.followsClassStyle ? rdfGraph : markUnfollowed(rdfGraph)
  return styledGraph.rdf.nodeLabels ? styledGraph : withNodeLabels(styledGraph)
}

export const constructGraphFromFile = (data) => {
  let graph
  let gangs = []

  if (data) {
    if (data.graph) {
      graph = data.graph
      gangs = data.gangs || []
    } else {
      graph = data
    }
  } else {
    graph = emptyGraph()
  }

  const notation = graph.notation ?? LPG
  if (notation !== LPG && notation !== RDF) {
    throw new ImportRefusal('unknown-notation', {notation})
  }

  const nodes = graph.nodes.map(node => ({
    id: node.id,
    position: new Point(node.position.x, node.position.y),
    caption: node.caption,
    labels: node.labels || [],
    properties: node.properties || {},
    style: node.style || {},
  }))

  const relationships = graph.relationships
    .filter(relationship =>
      nodes.some(node => node.id === relationship.fromId) &&
      nodes.some(node => node.id === relationship.toId))
    .map(relationship => ({
      id: relationship.id,
      fromId: relationship.fromId,
      toId: relationship.toId,
      type: relationship.type || '',
      properties: relationship.properties || {},
      style: relationship.style || {},
      ...(notation === RDF && readUnfollowed(relationship)),
    }))

  gangs.forEach(cluster => {
    cluster.position = new Point(cluster.position.x, cluster.position.y)
    cluster.initialPosition = new Point(cluster.initialPosition.x, cluster.initialPosition.y)
    cluster.members.forEach(member => {
      member.position = new Point(member.position.x, member.position.y)
    })
  })

  const result = {
    nodes,
    relationships,
    style: completeWithDefaults(graph.style)
  }

  return {
    graph: isRdf(graph) ? toRdfGraph(result, graph) : result,
    gangs
  }
}
