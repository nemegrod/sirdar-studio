import { getStyleSelector } from '../../selectors/style';
import { NodeShape } from '../NodeShape';
import { textWidth, wrapText } from '../textMeasurement';
import { ONTOLOGY } from './layers';
import { joinText } from './literals';
import { ownProperties, rdfsLinks, textValues } from './nodeProperties';
import { isRdf } from './notation';

// A class drawn as a table (LLD 5.15). The sizes are those of UX-T2.

const numberSetting = (node, graph) => (key) =>
  Number(getStyleSelector(node, key)(graph));

export const isClassTable = (node, graph) =>
  isRdf(graph) && graph.rdf?.classTables === true && node.layer === ONTOLOGY;

// The size setting at which the set font sizes hold, that of the theme (DES-058)
const standardRadius = 80;

const shownWords = 10;

// The drawn text of a comment: at most ten words, with the line breaks kept
const commentText = ({ text, language }) => {
  const trimmed = text.trim();
  const words = [...trimmed.matchAll(/\S+/g)];
  const last = words[shownWords - 1];
  const cut =
    words.length > shownWords
      ? `${trimmed.slice(0, last.index + last[0].length)} …`
      : trimmed;
  return language ? joinText(cut, language) : `"${cut}"`;
};

const maxCached = 10000;
const rdfsRowCache = new Map();

export const forgetRdfsRows = () => rdfsRowCache.clear();

// The `rdfs` rows of a class and their lines (UX-T7). Wrapped at the set font size
// and the width of a class of the standard radius, so that the lines are the same
// at every radius.
const rdfsContent = (node, rdf, font) => {
  const comments = textValues(node, 'rdfs:comment', rdf)
    .filter(({ text }) => text.trim())
    .map(({ text, language }) => ({ text, language }));
  const links = rdfsLinks(node, rdf)
    .map(({ name, value }) => ({ name, value: String(value ?? '').trim() }))
    .filter(({ value }) => value);
  if (comments.length + links.length === 0) return [];

  const key = JSON.stringify([font, comments, links]);
  let rows = rdfsRowCache.get(key);
  if (!rows) {
    const gap = 0.7 * font.fontSize;
    const width = 2 * standardRadius - 2 * gap;
    const below = (name, value) => ({
      name,
      beside: null,
      lines: wrapText(value, width, font),
    });
    rows = [
      ...comments.map((comment) => below('comment', commentText(comment))),
      ...links.map(({ name, value }) => {
        const shortName = name.replace(/^rdfs:/, '');
        const fits =
          !/[\r\n]/.test(value) &&
          textWidth(shortName, font) + gap + textWidth(value, font) <= width;
        return fits
          ? { name: shortName, beside: value, lines: [] }
          : below(shortName, value);
      }),
    ];
    if (rdfsRowCache.size >= maxCached) rdfsRowCache.clear();
    rdfsRowCache.set(key, rows);
  }
  return rows;
};

// Every size of a table, scaled by the size setting. The border is not scaled.
export const classTableSize = (node, graph) => {
  const setting = numberSetting(node, graph);
  const radius = setting('radius');
  const borderWidth = setting('border-width');
  const scale = radius / standardRadius;
  const nameFontSize = setting('caption-font-size') * scale;
  const setRowFontSize = setting('property-font-size');
  const rowFontSize = setRowFontSize * scale;
  const style = (key) => getStyleSelector(node, key)(graph);

  const rows = ownProperties(node, graph.rdf);
  const headerHeight = 2 * nameFontSize;
  const rowHeight = 1.75 * rowFontSize;
  const lineHeight = 1.25 * rowFontSize;
  const linePadding = 0.25 * rowFontSize;
  const rdfsRows = rdfsContent(node, graph.rdf, {
    fontFamily: style('font-family'),
    fontWeight: style('property-font-weight'),
    fontSize: setRowFontSize,
  }).map((row) => ({
    ...row,
    height: (1 + row.lines.length) * lineHeight + 2 * linePadding,
  }));
  const rdfsHeight = rdfsRows.reduce((sum, { height }) => sum + height, 0);
  // Never lower than it is wide
  const innerHeight = Math.max(
    2 * radius,
    headerHeight + rdfsHeight + rows.length * rowHeight
  );
  return {
    rows,
    nameFontSize,
    rowFontSize,
    padding: 0.7 * rowFontSize,
    hairline: scale,
    corner: Math.min(0.4 * rowFontSize, radius / 4),
    headerHeight,
    rowHeight,
    rdfsRows,
    rdfsHeight,
    lineHeight,
    linePadding,
    strongLine: 2 * scale,
    halfWidth: radius + borderWidth,
    halfHeight: borderWidth + innerHeight / 2,
  };
};

// The `rdf` of a diagram that draws its classes as tables, or does not. The same
// reference when nothing changes.
export const withClassTables = (rdf, on) => {
  if ((rdf.classTables === true) === (on === true)) {
    return rdf;
  }
  const { classTables, ...rest } = rdf;
  return on === true ? { ...rest, classTables: true } : rest;
};

// The shape of a node as it is drawn, with its border. An individual has the
// size of its class only in a graph after `withClassStyles`.
export const nodeShape = (node, graph) => {
  if (isClassTable(node, graph)) {
    const { halfWidth, halfHeight, corner } = classTableSize(node, graph);
    return new NodeShape(halfWidth - corner, halfHeight - corner, corner);
  }
  const setting = numberSetting(node, graph);
  return NodeShape.circle(setting('radius') + setting('border-width'));
};

// For the preview of a node that a drag creates. A circle is without the border.
export const newNodeShape = (layer, graph) => {
  const node = { layer, properties: {}, style: {} };
  return isClassTable(node, graph)
    ? nodeShape(node, graph)
    : NodeShape.circle(graph.style.radius);
};
