import {
  createLiveLayout,
  layoutNewNodes,
  repulsion,
  resolveOverlaps,
} from './liveLayout';

// Runs the layout with frames that are driven by hand
const run = () => {
  const frames = [];
  let time = 0;
  const result = { positions: null, moving: null, frames };
  result.layout = createLiveLayout({
    onUpdate: (positions, moving) =>
      Object.assign(result, { positions, moving }),
    requestFrame: (callback) => frames.push(callback),
    cancelFrame: () => (frames.length = 0),
    now: () => time,
  });
  result.frame = () => {
    time += 1000 / 60;
    frames.shift()();
  };
  result.untilRest = () => {
    let count = 0;
    while (frames.length > 0) {
      result.frame();
      if (++count > 1000) throw new Error('The layout does not come to rest');
    }
    return count;
  };
  return result;
};

const grid = (count, radius = 54) =>
  Array.from({ length: count }, (_, i) => ({
    id: 'n' + i,
    x: (i % 5) * 60,
    y: Math.floor(i / 5) * 60,
    radius,
  }));
const chain = (count) =>
  Array.from({ length: count - 1 }, (_, i) => ({
    source: 'n' + i,
    target: 'n' + (i + 1),
  }));
const graph = (count) => ({
  nodes: grid(count),
  links: chain(count),
  density: 50,
});

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const expectNoOverlap = (positions, radius = 54) => {
  const all = Object.values(positions);
  all.forEach((a, i) =>
    all.slice(i + 1).forEach((b) => {
      expect(distance(a, b)).toBeGreaterThanOrEqual(1.95 * radius);
    })
  );
};

const spread = ({ positions }) => {
  const all = Object.values(positions);
  return Math.max(...all.flatMap((a) => all.map((b) => distance(a, b))));
};

it('comes to rest without overlap and then asks for no more frames', () => {
  const live = run();
  live.layout.start(graph(15));
  live.frame();
  expect(live.moving).toBe(true);
  live.untilRest();
  expect(live.moving).toBe(false);
  expect(live.frames).toHaveLength(0);
  expectNoOverlap(live.positions);
});

it('gives the same positions for the same input', () => {
  const [first, second] = [run(), run()].map((live) => {
    live.layout.start(graph(10));
    live.untilRest();
    return live.positions;
  });
  expect(first).toEqual(second);
});

it('separates nodes that start at the same point without throwing them far away', () => {
  const live = run();
  const nodes = grid(3).map((node) => ({ ...node, x: 0, y: 0 }));
  live.layout.start({ nodes, links: [], density: 50 });
  live.frame();
  expect(spread(live)).toBeLessThan(200);
  live.untilRest();
  expectNoOverlap(live.positions);
});

it('keeps a dragged node where it is dropped until it is unpinned', () => {
  const live = run();
  live.layout.start(graph(6));
  live.untilRest();
  live.layout.drag('n0', { x: 500, y: 400 });
  live.frame();
  live.layout.release('n0');
  live.layout.setDensity(90);
  live.untilRest();
  expect(live.positions.n0).toEqual({ x: 500, y: 400 });

  live.layout.unpin('n0');
  live.untilRest();
  expect(distance(live.positions.n0, { x: 500, y: 400 })).toBeGreaterThan(50);

  live.layout.drag('n1', { x: -900, y: 0 });
  live.layout.release('n1');
  live.layout.unpinAll();
  live.untilRest();
  expect(live.positions.n1.x).toBeGreaterThan(-900);
});

it('spreads the nodes more at a higher density value', () => {
  const spreads = [0, 50, 100].map((density) => {
    const live = run();
    live.layout.start({ ...graph(10), density });
    live.untilRest();
    return spread(live);
  });
  expect(spreads[0]).toBeLessThan(spreads[1]);
  expect(spreads[1]).toBeLessThan(spreads[2]);
});

it('starts again when a node gets larger, and follows new and removed nodes', () => {
  const live = run();
  live.layout.start(graph(4));
  live.untilRest();
  live.layout.update({ nodes: grid(4, 120), links: chain(4) });
  expect(live.frames).toHaveLength(1);
  live.untilRest();
  expectNoOverlap(live.positions, 120);

  const kept = grid(5).slice(1);
  live.layout.update({
    nodes: kept,
    links: chain(5).filter(({ source }) => source !== 'n0'),
  });
  live.untilRest();
  expect(Object.keys(live.positions)).toEqual(['n1', 'n2', 'n3', 'n4']);
});

it('ignores a drag of a node that has left the layout', () => {
  const live = run();
  live.layout.start(graph(3));
  live.layout.drag('n0', { x: 0, y: 0 });
  live.layout.update({ nodes: grid(3).slice(1), links: [] });
  live.layout.drag('n0', { x: 50, y: 0 });
  live.untilRest();
  expect(Object.keys(live.positions)).toEqual(['n1', 'n2']);
});

it('stops without an outstanding frame', () => {
  const live = run();
  live.layout.start(graph(3));
  live.layout.stop();
  expect(live.frames).toHaveLength(0);
});

it('moves only free nodes to resolve the last overlaps', () => {
  const nodes = [
    { id: 'n2', x: 10, y: 0, radius: 50 },
    { id: 'n0', x: 0, y: 0, radius: 50, fx: 0, fy: 0 },
    { id: 'n3', x: 5, y: 5, radius: 50, fx: 5, fy: 5 },
    { id: 'n1', x: 0, y: 0, radius: 50 },
  ];
  resolveOverlaps(nodes);
  const [n2, n0, n3, n1] = nodes;
  expect([n0.x, n0.y, n3.x, n3.y]).toEqual([0, 0, 5, 5]);
  for (const [a, b] of [
    [n1, n2],
    [n1, n0],
    [n1, n3],
    [n2, n0],
    [n2, n3],
  ]) {
    expect(distance(a, b)).toBeGreaterThanOrEqual(95);
  }
});

it('pushes with 400, 1500 and 12000 at the ends and the middle', () => {
  expect([0, 50, 100].map((density) => -repulsion(density))).toEqual([
    400, 1500, 12000,
  ]);
});

// Placing new nodes once, for the Turtle import (LLD 5.04, DES-042)
describe('layoutNewNodes', () => {
  const node = (id, x, y, fixed = false, radius = 54) => ({
    id,
    x,
    y,
    radius,
    fixed,
  });
  const link = (source, target) => ({ source, target });
  const place = (nodes, links = []) =>
    layoutNewNodes({ nodes, links, density: 50 });
  // The given nodes where they are after the layout
  const moved = (nodes, places) =>
    nodes.map((n) => ({ ...n, ...(places.get(n.id) || {}) }));

  // Every new circle is apart from all others
  const expectNewApart = (nodes, places) => {
    const all = moved(nodes, places);
    all.forEach((a) =>
      all
        .filter((b) => !a.fixed && b.id !== a.id)
        .forEach((b) =>
          expect(distance(a, b)).toBeGreaterThanOrEqual(a.radius + b.radius)
        )
    );
  };

  const toSegment = (p, a, b) => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
    const t = Math.min(Math.max(along, 0), 1);
    return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
  };
  const arrowsThroughNodes = (nodes, links) => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return links.filter(({ source, target }) =>
      nodes.some(
        (n) =>
          n.id !== source &&
          n.id !== target &&
          toSegment(n, byId.get(source), byId.get(target)) < n.radius
      )
    );
  };

  it('untangles a ring, so that no arrow runs through a node', () => {
    const nodes = [
      node('n0', 0, 0),
      node('n1', 300, 0),
      node('n2', 150, 0),
      node('n3', 0, 150),
      node('n4', 150, 150),
    ];
    const ring = chain(5).concat(link('n4', 'n0'));
    expect(arrowsThroughNodes(nodes, ring)).not.toHaveLength(0);
    const places = place(nodes, ring);
    expect(arrowsThroughNodes(moved(nodes, places), ring)).toEqual([]);
    expectNewApart(nodes, places);
  });

  it('gives only the new nodes, leaves its input unchanged and is repeatable', () => {
    const nodes = [
      node('old', 0, 0, true),
      node('a', 0, 0),
      node('b', 60, 0),
      node('c', 120, 0),
    ];
    const links = [link('a', 'old'), link('b', 'a'), link('c', 'c')];
    const given = structuredClone({ nodes, links });
    const places = place(nodes, links);
    expect([...places.keys()]).toEqual(['a', 'b', 'c']);
    expect({ nodes, links }).toEqual(given);
    expect(place(nodes, links)).toEqual(places);
    expectNewApart(nodes, places);
  });

  it('keeps new circles clear of fixed ones that leave no gap', () => {
    const fixed = Array.from({ length: 49 }, (_, i) =>
      node('f' + i, ((i % 7) - 3) * 110, (Math.floor(i / 7) - 3) * 110, true)
    );
    const nodes = [
      ...fixed,
      node('big', 0, 0, false, 200),
      node('small', 0, 0, false, 30),
      node('other', 0, 0, false, 80),
    ];
    const places = place(nodes, [link('big', 'f24'), link('small', 'f24')]);
    expect([...places.keys()]).toEqual(['big', 'small', 'other']);
    expectNewApart(nodes, places);
  });

  it('brings a new node nearer to the fixed node that it has an arrow to', () => {
    const nodes = [node('old', 0, 0, true), node('a', 1000, 0)];
    const places = place(nodes, [link('a', 'old')]);
    expect(distance(places.get('a'), nodes[0])).toBeLessThan(400);
    expectNewApart(nodes, places);
  });

  it('does not let a node without arrows drift away from ten fixed nodes', () => {
    const fixed = Array.from({ length: 10 }, (_, i) =>
      node('f' + i, (i % 5) * 120, Math.floor(i / 5) * 120, true)
    );
    const nodes = [...fixed, node('a', 3000, 0)];
    const places = place(nodes);
    expect(distance(places.get('a'), { x: 240, y: 60 })).toBeLessThan(1000);
    expectNewApart(nodes, places);
  });

  it('places nodes without any fixed node and without arrows', () => {
    const nodes = grid(8).map((n) => ({ ...n, x: 0, y: 0, fixed: false }));
    const places = place(nodes);
    expect(places.size).toBe(8);
    expectNewApart(nodes, places);
  });
});
