import BoundingBox, { pictureBounds } from './BoundingBox';
import { renderSvgDom } from './offScreenSvgRenderer';

vi.hoisted(() => {
  // jsdom has no canvas; it is asked for only to measure text
  HTMLCanvasElement.prototype.getContext = () => null;
});

const rdf = { baseIri: 'http://example.org/', prefixes: [], objectProperties: [] };

test('a picture has the bounds of what it shows', () => {
  const bounds = new BoundingBox(-50, 150, -20, 60);
  expect(pictureBounds({ boundingBox: () => bounds })).toBe(bounds);
});

test.each([
  ['LPG', {}],
  ['RDF', { notation: 'RDF', rdf }],
])('a picture of an empty %s diagram has a real size', (_, notation) => {
  const svg = renderSvgDom(
    { ...notation, nodes: [], relationships: [], style: {} },
    {}
  );
  expect(svg.getAttribute('width')).toBe('100');
  expect(svg.getAttribute('height')).toBe('100');
  expect(svg.getAttribute('viewBox')).toBe('0 0 100 100');
});
