import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import { RDF } from '../model/rdf/notation';
import { computeRelationshipAttachments } from './relationshipAttachment';
import ResolvedRelationship from './ResolvedRelationship';
import { RoutedRelationshipBundle } from './RoutedRelationshipBundle';
import VisualNode from './VisualNode';

const marginStart = 3;
const marginEnd = 7;
const textContext = { measureText: (text) => ({ width: text.length * 8 }) };

const tenProperties = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [`p${i}`, 'xsd:string'])
);

// Arrows between a class with ten properties at the origin and one without
const route = (classTables, target, arrows) => {
  const empty = emptyGraph(RDF);
  const node = (id, position, properties) => ({
    id,
    caption: id,
    labels: [],
    layer: 'ontology',
    position,
    properties,
    style: {},
  });
  const graph = {
    ...empty,
    style: {
      ...empty.style,
      radius: 80,
      'border-width': 2,
      'caption-font-size': 20,
      'property-font-size': 16,
      'margin-start': marginStart,
      'margin-end': marginEnd,
    },
    rdf: { ...empty.rdf, ...(classTables && { classTables: true }) },
    nodes: [
      node('high', new Point(0, 0), tenProperties),
      node('square', target, {}),
    ],
    relationships: arrows.map(({ from, to, style = {} }, i) => ({
      id: `r${i}`,
      fromId: from,
      toId: to,
      type: 'knows',
      properties: {},
      style,
    })),
  };
  const nodes = Object.fromEntries(
    graph.nodes.map((n) => [
      n.id,
      new VisualNode(n, graph, false, false, textContext, {}),
    ])
  );
  const attachments = computeRelationshipAttachments(graph, nodes);
  const bundle = new RoutedRelationshipBundle(
    graph.relationships.map(
      (r) =>
        new ResolvedRelationship(
          r,
          nodes[r.fromId],
          nodes[r.toId],
          attachments.start[r.id],
          attachments.end[r.id],
          false
        )
    ),
    graph,
    { entities: [] },
    textContext,
    {}
  );
  return bundle.routedRelationships;
};

// Where the shaft starts and the head has its point, on the canvas
const endsOf = (arrow) => {
  const { headHeight, chinHeight } = arrow.dimensions;
  switch (arrow.constructor.name) {
    case 'BalloonArrow': {
      const place = (point) =>
        point
          .rotate(arrow.angle)
          .translate(arrow.nodeCentre.vectorFromOrigin());
      return [
        place(arrow.startAttach),
        place(new Point(arrow.endRadius, 0).rotate(arrow.deflection)),
      ];
    }
    case 'ElbowArrow': {
      const { start, end, endDirection } = arrow.path;
      const head = new Point(headHeight - chinHeight, 0)
        .rotate(endDirection)
        .vectorFromOrigin();
      return [start, end.translate(head)];
    }
    case 'RectilinearArrow':
      return [arrow.path.start, arrow.path.end];
    default:
      return [arrow.startAttach, arrow.endAttach].map((point) =>
        point
          .rotate(arrow.angle)
          .translate(arrow.startCentre.vectorFromOrigin())
      );
  }
};

const expectAtEdges = (routed, endMargin = marginEnd) =>
  routed.forEach(({ arrow, resolvedRelationship: { from, to } }) => {
    const [start, end] = endsOf(arrow);
    const gap = (node, point) =>
      node.shape.distance(point.vectorFrom(node.position));
    expect(gap(from, start)).toBeCloseTo(marginStart, 6);
    expect(gap(to, end)).toBeCloseTo(endMargin, 6);
  });

const there = { from: 'high', to: 'square' };
const back = { from: 'square', to: 'high' };
const attached = (start, end) => ({
  ...there,
  style: { 'attachment-start': start, 'attachment-end': end },
});
const flat = new Point(900, 60);
const steep = new Point(120, 1100);
const diagonal = new Point(500, 900);

describe.each([
  ['tables', true],
  ['circles', false],
])('arrows between %s', (_, classTables) => {
  const kindsOf = (routed) => routed.map(({ arrow }) => arrow.constructor.name);

  it('start and end at the edge when there is one', () => {
    [flat, steep, diagonal].forEach((target) => {
      const routed = route(classTables, target, [there]);
      expect(kindsOf(routed)).toEqual(['StraightArrow']);
      expectAtEdges(routed);
    });
  });

  it('start and end at the edge when they are parallel, without bending back', () => {
    [flat, steep, diagonal].forEach((target) => {
      const routed = route(classTables, target, [there, back, there]);
      expect(kindsOf(routed)).toEqual([
        'ParallelArrow',
        'StraightArrow',
        'ParallelArrow',
      ]);
      expectAtEdges(routed);
      [routed[0].arrow, routed[2].arrow].forEach((arrow) =>
        [arrow.startAttach, arrow.endAttach].forEach(({ y }) =>
          expect(Math.abs(y)).toBeLessThanOrEqual(Math.abs(arrow.displacement))
        )
      );
    });
  });

  it('start and end at the edge with an elbow and at right angles', () => {
    const elbow = route(classTables, diagonal, [attached('right', 'normal')]);
    expect(kindsOf(elbow)).toEqual(['ElbowArrow']);
    expectAtEdges(elbow);
    const elbowAtEnd = route(classTables, diagonal, [
      attached('normal', 'left'),
    ]);
    expectAtEdges(elbowAtEnd);
    const rectilinear = route(classTables, diagonal, [
      attached('bottom', 'left'),
    ]);
    expect(kindsOf(rectilinear)).toEqual(['RectilinearArrow']);
    expectAtEdges(rectilinear);
  });

  it('start and end at the edge in a loop, which has one margin', () => {
    const loop = route(classTables, flat, [{ from: 'high', to: 'high' }]);
    expect(kindsOf(loop)).toEqual(['BalloonArrow']);
    expectAtEdges(loop, marginStart);
  });
});

it('keeps the radius plus the margin between circles', () => {
  const [{ arrow }] = route(false, new Point(600, 0), [there]);
  expect(arrow.startAttach.x).toBe(82 + marginStart);
  expect(arrow.endAttach.x).toBe(600 - 82 - marginEnd);
});

it('goes round a high table', () => {
  // From the right side to a node on the left, so past the table's top or bottom
  const [{ arrow, resolvedRelationship }] = route(true, new Point(-500, 0), [
    attached('right', 'left'),
  ]);
  const { halfHeight } = resolvedRelationship.from.shape;
  const farthest = Math.max(
    ...arrow.path.waypoints.map(({ point }) => Math.abs(point.y))
  );
  expect(farthest).toBeGreaterThan(halfHeight);
});
