import { emptyGraph } from '../Graph';
import {
  classTableSize,
  isClassTable,
  newNodeShape,
  nodeShape,
} from './classTable';
import { LPG, RDF } from './notation';

// No canvas in jsdom: every character is half the font size wide
vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const style = {
  radius: 80,
  'border-width': 2,
  'caption-font-size': 20,
  'property-font-size': 16,
};
const graphWith = (classTables, notation = RDF) => {
  const graph = emptyGraph(notation);
  return {
    ...graph,
    style: { ...graph.style, ...style },
    ...(classTables && { rdf: { ...graph.rdf, classTables: true } }),
  };
};
const tables = graphWith(true);
const aClass = (properties = {}, own = {}) => ({
  layer: 'ontology',
  properties,
  style: own,
});
const rows = (count) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`p${i}`, 'xsd:string'])
  );

it('is as wide as the circle', () => {
  const circle = nodeShape(aClass(), graphWith(false));
  expect(circle).toMatchObject({ isCircle: true, halfWidth: 82 });
  expect(nodeShape(aClass(), tables)).toMatchObject({
    isCircle: false,
    halfWidth: 82,
    cornerRadius: 6.4,
  });
  expect(nodeShape(aClass(rows(6)), tables).halfWidth).toBeCloseTo(82, 10);
  expect(nodeShape(aClass({}, { radius: 40 }), tables).halfWidth).toBeCloseTo(
    42,
    10
  );
});

it.each([0, 1, 4])('is exactly square with %i properties', (count) => {
  const { halfWidth, halfHeight } = classTableSize(aClass(rows(count)), tables);
  expect(halfHeight).toBe(halfWidth);
});

it.each([5, 6])('is as high as header and rows with %i properties', (count) => {
  expect(
    2 * classTableSize(aClass(rows(count)), tables).halfHeight
  ).toBeCloseTo(4 + 40 + count * 28, 10);
});

it.each([
  [40, 0],
  [40, 6],
  [160, 0],
  [160, 6],
])('keeps its proportions at radius %i with %i rows', (radius, count) => {
  const properties = {
    ...rows(count),
    ...(count && { 'rdfs:comment': 'The largest cat of the Americas' }),
  };
  const sizeAt = (value) => {
    const {
      rows: _,
      rdfsRows,
      ...size
    } = classTableSize(
      aClass(properties, { radius: value, 'border-width': 0 }),
      tables
    );
    return {
      lines: rdfsRows.map(({ height: _, ...row }) => row),
      size: {
        ...size,
        ...Object.fromEntries(
          rdfsRows.map((row, i) => [`rdfsRow${i}`, row.height])
        ),
      },
    };
  };
  const standard = sizeAt(80);
  expect(standard.size).toMatchObject({ nameFontSize: 20, rowFontSize: 16 });
  const scaled = sizeAt(radius);
  expect(scaled.lines).toEqual(standard.lines);
  expect(Object.keys(scaled.size)).toEqual(Object.keys(standard.size));
  Object.entries(standard.size).forEach(([name, value]) =>
    expect(scaled.size[name], name).toBeCloseTo((value * radius) / 80, 10)
  );
});

const rdfsRows = (properties) =>
  classTableSize(aClass(properties), tables).rdfsRows.map(
    ({ height: _, ...row }) => row
  );
const comment = (value) => rdfsRows({ 'rdfs:comment': value })[0].lines;

it('has comments first, then seeAlso and isDefinedBy, and no other rdfs row', () => {
  const node = {
    'rdfs:isDefinedBy': 'ex:a',
    'rdfs:seeAlso': 'ex:b',
    'rdfs:label': 'Name',
    'rdfs:comment': 'One',
    'rdfs:comment ': ' \n ',
    'rdfs:seeAlso ': '',
    'rdfs:comment  ': 'Two',
  };
  expect(rdfsRows(node).map((row) => row.name)).toEqual([
    'comment',
    'comment',
    'seeAlso',
    'isDefinedBy',
  ]);
});

it('draws ten words of a comment, and cuts the rest', () => {
  const ten = 'a b c d e\nf g h i j';
  expect(comment(ten)).toEqual(['"a b c d e', 'f g h i j"']);
  expect(comment(`"${ten} k"@sv`)).toEqual(['"a b c d e', 'f g h i j …"@sv']);
});

it('places a short link beside its name and a long IRI below it', () => {
  expect(rdfsRows({ 'rdfs:seeAlso': 'ex:b' })).toEqual([
    { name: 'seeAlso', beside: 'ex:b', lines: [] },
  ]);
  const iri = 'https://example.org/species/panthera-onca/habitat';
  const [row] = rdfsRows({ 'rdfs:seeAlso': iri });
  expect(row.beside).toBeNull();
  expect(row.lines.length).toBeGreaterThan(1);
  expect(row.lines.join('')).toBe(iri);
});

it('stays square with one comment, and grows with all its rows', () => {
  const size = (properties) => classTableSize(aClass(properties), tables);
  const one = size({ 'rdfs:comment': 'A large cat' });
  expect(one.rdfsRows).toHaveLength(1);
  expect(one.halfHeight).toBe(one.halfWidth);
  const many = size({
    ...rows(3),
    'rdfs:comment': 'The largest cat of the whole of the Americas',
    'rdfs:seeAlso': 'ex:b',
  });
  const rdfs = many.rdfsRows.reduce((sum, { height }) => sum + height, 0);
  expect(2 * many.halfHeight).toBeCloseTo(4 + 40 + rdfs + 3 * 28, 10);
  expect(many.halfHeight).toBeGreaterThan(many.halfWidth);
});

it('has the datatype properties as rows, and no comment', () => {
  const node = aClass({
    title: 'xsd:string',
    'rdfs:comment': 'A text',
    '': 'xsd:date',
  });
  expect(classTableSize(node, tables).rows).toEqual([
    { key: 'title', value: 'xsd:string' },
    { key: '', value: 'xsd:date' },
  ]);
});

it('leaves everything else a circle', () => {
  const individual = { ...aClass(rows(3)), layer: 'assets' };
  expect(nodeShape(individual, tables).isCircle).toBe(true);
  expect(isClassTable(aClass(), graphWith(false))).toBe(false);
  expect(isClassTable(aClass(), graphWith(true, LPG))).toBe(false);
});

it('gives the preview of a new node its shape', () => {
  expect(newNodeShape('ontology', tables)).toEqual(nodeShape(aClass(), tables));
  expect(newNodeShape('assets', tables)).toMatchObject({
    isCircle: true,
    radius: 80,
  });
  expect(newNodeShape('ontology', graphWith(false)).radius).toBe(80);
});
