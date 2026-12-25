import { ASSETS, ONTOLOGY } from './layers';
import { parseLiteral, rdfsLabel } from './literals';
import { encodeLocal, labelFor, nameForIri, nameToIri } from './names';

// The labels, the IRI and the canvas text of a node in an RDF diagram (LLD 5.13).
// They are worked out from what is stored: `caption`, and the optional fields
// `iri`, `language` and `nameOnly`. The labels after the first are properties with
// the key `rdfs:label`. LPG nodes have none of this.

const isBlank = (text) => !text?.trim();

const isLabelKey = (key, rdf) => nameToIri(key, rdf).iri === rdfsLabel;

// Whether the text by itself is a name with a known prefix or a full IRI
const isIriName = (text, rdf) =>
  ['prefixed', 'full'].includes(nameToIri(text, rdf).kind);

// The label that `caption` gives by itself, or '' if there is none. A text that is
// a name with a known prefix or a full IRI is only the IRI, unless the IRI is fixed.
const captionLabel = ({ caption, iri, nameOnly }, rdf) => {
  if (isBlank(caption) || nameOnly) {
    return '';
  }
  if (iri) {
    return caption;
  }
  return nameToIri(caption, rdf).kind === 'local' ? caption.trim() : '';
};

// A value that is empty or has a datatype is not a label
export const furtherLabels = ({ properties }, rdf) =>
  Object.entries(properties)
    .filter(([key]) => isLabelKey(key, rdf))
    .flatMap(([key, value]) => {
      const { literal, language, datatype } = parseLiteral(value, rdf);
      return datatype || isBlank(literal)
        ? []
        : [{ key, text: literal, ...(language && { language }) }];
    });

export const labelsOf = (node, rdf) => {
  const text = captionLabel(node, rdf);
  const { language } = node;
  return [
    ...(text ? [{ text, ...(language && { language }) }] : []),
    ...furtherLabels(node, rdf).map(({ key, ...label }) => label),
  ];
};

// The text of the first label, or ''
export const labelOf = (node, rdf) => labelsOf(node, rdf)[0]?.text ?? '';

// What the IRI of a node comes from: the name that fixes it, otherwise the text,
// otherwise the first label
export const nodeName = (node, rdf) => {
  const { iri, caption } = node;
  return (
    iri ??
    (isBlank(caption) ? furtherLabels(node, rdf)[0]?.text ?? '' : caption)
  );
};

const iriFromId = ({ id }, rdf) => rdf.baseIri + encodeLocal(String(id));

export const nodeToIri = (node, rdf) =>
  nameToIri(nodeName(node, rdf), rdf).iri ?? iriFromId(node, rdf);

// The IRI in short form, or '' if the node has no name
export const iriText = (node, rdf) => {
  if (isBlank(nodeName(node, rdf))) {
    return '';
  }
  const iri = nodeToIri(node, rdf);
  return nameForIri(iri, rdf) ?? iri;
};

// The IRI as the panel shows it: with a prefix, which is empty for the base IRI, or
// in full
export const panelIriText = (node, rdf) => {
  if (isBlank(nodeName(node, rdf))) {
    return '';
  }
  const iri = nodeToIri(node, rdf);
  const prefixed = nameForIri(iri, { ...rdf, baseIri: '' });
  if (nameToIri(prefixed, rdf).kind === 'prefixed') {
    return prefixed;
  }
  const name = nameForIri(iri, rdf);
  return nameToIri(name, rdf).kind === 'local' ? `:${name}` : iri;
};

// What the user writes in the IRI field: the name to store, or the unknown prefix
// that refuses it. Only this field reads the empty prefix, since a stored name that
// starts with a colon must keep its IRI.
export const readPanelIri = (text, rdf) => {
  let name = text.trim();
  if (name.startsWith(':')) {
    const rest = name.substring(1).trim();
    // The start of a rest with a colon could be read as a prefix
    name = rest.includes(':') ? rdf.baseIri + encodeLocal(rest) : rest;
  }
  return nameToIri(name, rdf).unknownPrefix
    ? { unknownPrefix: name.split(':', 1)[0] }
    : { name };
};

export const canvasText = (node, rdf) =>
  labelOf(node, rdf) || (node.nameOnly && node.caption) || iriText(node, rdf);

// How the panel names a class
export const className = (node, rdf) =>
  canvasText(node, rdf) || `(unnamed class ${node.id})`;

// The same where the IRI is shown too
export const classText = (node, rdf) => {
  const label = labelOf(node, rdf);
  const iri = panelIriText(node, rdf);
  return label ? `${label} (${iri})` : iri || `(unnamed class ${node.id})`;
};

// How warnings and titles name the node
export const nodeItem = (node, rdf) => ({
  id: node.id,
  kind: node.layer === ONTOLOGY ? 'class' : 'individual',
  text: canvasText(node, rdf),
});

// The node with the text to draw as `caption`, and the text as the user wrote it
// as `writtenCaption` where it differs. No label is drawn as a property. Other
// nodes keep their references.
export const drawnNode = (node, rdf) => {
  const text = canvasText(node, rdf);
  const drawn =
    text === (node.caption ?? '')
      ? node
      : { ...node, caption: text, writtenCaption: node.caption };
  const entries = Object.entries(node.properties);
  const rows = entries.filter(([key]) => !isLabelKey(key, rdf));
  return rows.length === entries.length
    ? drawn
    : { ...drawn, properties: Object.fromEntries(rows) };
};

export const withCanvasTexts = (graph) => {
  const nodes = graph.nodes.map((node) => drawnNode(node, graph.rdf));
  return nodes.some((node, i) => node !== graph.nodes[i])
    ? { ...graph, nodes }
    : graph;
};

const withCaption = ({ nameOnly, ...node }, caption) => ({ ...node, caption });

// Without a fixed IRI, a caption that looks like a name would not be a label. Its
// name is therefore stored as the IRI too, which is the one that it gives.
const withKeptLabel = (node, rdf) =>
  !node.iri && isIriName(node.caption, rdf)
    ? { ...node, iri: node.caption.trim() }
    : node;

// Such an IRI still follows the label, so it goes when the text changes
const withoutKeptLabel = (node, rdf) => {
  const { iri, ...rest } = node;
  return iri && iri === node.caption?.trim() && isIriName(iri, rdf)
    ? rest
    : node;
};

// Text for the first label. The further ones stay (DES-053).
export const withText = (node, caption, rdf) =>
  furtherLabels(node, rdf).length === 0
    ? withCaption(node, caption)
    : withKeptLabel(withCaption(withoutKeptLabel(node, rdf), caption), rdf);

// Removes the label in `caption`, and moves the next one there
export const withoutFirstLabel = (node, rdf) => {
  const [next] = furtherLabels(node, rdf);
  if (!next) {
    return withLanguage(withCaption(node, ''), '');
  }
  const { [next.key]: moved, ...properties } = node.properties;
  const following = withCaption(withoutKeptLabel(node, rdf), next.text);
  return withKeptLabel(
    { ...withLanguage(following, next.language), properties },
    rdf
  );
};

// Fixes the IRI, or lets it follow the label again if the text is blank
export const withIri = (node, text, rdf) => {
  const { iri: oldIri, ...rest } = withCaption(node, captionLabel(node, rdf));
  const iri = text.trim();
  if (iri !== '') {
    return { ...rest, iri };
  }
  return furtherLabels(node, rdf).length > 0 ? withKeptLabel(rest, rdf) : rest;
};

export const withLanguage = ({ language: oldLanguage, ...node }, language) =>
  language ? { ...node, language } : node;

// Gives a node without a label one from a statement, and fixes the IRI that the
// node has. Null if no name gives that IRI. An older node without a text has its IRI
// from its id, also when it has a label among its properties.
export const withLabel = (node, { text, language }, rdf) => {
  const name = node.iri ?? node.caption;
  const iri = isBlank(name) ? nameForIri(iriFromId(node, rdf), rdf) : name;
  return iri === null
    ? null
    : { ...withLanguage(withCaption(node, text), language), iri };
};

// What a copy of the node takes along
export const nameFields = ({ iri, language, nameOnly }) => ({
  ...(iri && { iri }),
  ...(language && { language }),
  ...(nameOnly && { nameOnly }),
});

// A node from an earlier version, where the caption was the name and an rdfs:label
// was a property. The IRI and the exported statements stay the same.
const withNodeLabel = (node, rdf) => {
  if (node.iri) {
    return node;
  }
  const [first] = furtherLabels(node, rdf);
  const labelled = first && withLabel(node, first, rdf);
  if (labelled) {
    const { [first.key]: moved, ...properties } = node.properties;
    return { ...labelled, properties };
  }
  const isLabel =
    !Object.keys(node.properties).some((key) => isLabelKey(key, rdf)) &&
    labelFor([node.caption], rdf);
  return isBlank(node.caption) || isLabel ? node : { ...node, nameOnly: true };
};

export const withNodeLabels = (graph) => ({
  ...graph,
  rdf: { ...graph.rdf, nodeLabels: true },
  nodes: graph.nodes.map((node) => withNodeLabel(node, graph.rdf)),
});

// Whether the diagram has only the individual that a new one starts with, and
// nothing is written or set on it (FR-037(e)). A language without a label is nothing.
export const isUntouched = ({ nodes, relationships }) => {
  if (nodes.length !== 1 || relationships.length > 0) {
    return false;
  }
  const [{ layer, caption, iri, properties, style }] = nodes;
  return (
    layer === ASSETS &&
    isBlank(caption) &&
    !iri &&
    Object.keys(properties).length === 0 &&
    Object.keys(style).length === 0
  );
};

export const isEmptyDiagram = (graph) =>
  !graph.rdf.hidden && (graph.nodes.length === 0 || isUntouched(graph));

// What an import adds to: the graph without an individual that it replaces
export const withoutUntouched = (graph) =>
  isUntouched(graph) && isEmptyDiagram(graph) ? { ...graph, nodes: [] } : graph;
