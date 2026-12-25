import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';

const frameDuration = 1000 / 60;
const maxTicksPerFrame = 4;
const maxExtraTicks = 120;
const allowedOverlap = 0.05;
const collisionMargin = 10;
const linkGap = 100;
// How far apart the circles of new nodes are, so that rounding gives no overlap
const newNodeGap = 1;
const centringStrength = 0.05;
// Without a limit, long arrows and nodes at the same point make the nodes jump
// by hundreds of pixels in the first frames.
const maxStep = 40;

// 400 at density 0, 1500 at 50 and 12000 at 100
export const repulsion = (density) =>
  density <= 50
    ? -400 * (1500 / 400) ** (density / 50)
    : -1500 * 8 ** ((density - 50) / 50);

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const isHeld = (node) => node.fx != null;

// At rest in view mode, circles may overlap a little
const overlapsTooMuch = (a, b) =>
  a.radius + b.radius - Math.hypot(a.x - b.x, a.y - b.y) >
  allowedOverlap * Math.min(a.radius, b.radius);

const isCovered = (a, b) =>
  Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius + newNodeGap;

const hasOverlap = (nodes) =>
  nodes.some((a, i) =>
    nodes
      .slice(i + 1)
      .some((b) => !(isHeld(a) && isHeld(b)) && overlapsTooMuch(a, b))
  );

const nearestFreePlace = (node, obstacles, overlaps) => {
  const step = Math.max(node.radius / 2, 1);
  for (let distance = step; ; distance += step) {
    const places = Math.max(8, Math.ceil((2 * Math.PI * distance) / step));
    for (let i = 0; i < places; i++) {
      const angle = (2 * Math.PI * i) / places;
      const place = {
        x: node.x + distance * Math.cos(angle),
        y: node.y + distance * Math.sin(angle),
        radius: node.radius,
      };
      if (!obstacles.some((obstacle) => overlaps(place, obstacle))) {
        return place;
      }
    }
  }
};

// Moves the nodes that are not held, in the given order, away from the held ones
// and those before them
export const resolveOverlaps = (nodes, overlaps = overlapsTooMuch) => {
  const obstacles = nodes.filter(isHeld);
  for (const node of nodes) {
    if (isHeld(node)) {
      continue;
    }
    if (obstacles.some((obstacle) => overlaps(node, obstacle))) {
      const { x, y } = nearestFreePlace(node, obstacles, overlaps);
      Object.assign(node, { x, y, vx: 0, vy: 0 });
    }
    obstacles.push(node);
  }
};

// The forces of view mode. The centre is that of the nodes as they are given.
const createSimulation = (startNodes, density) => {
  const centre = (key) =>
    startNodes.reduce((sum, node) => sum + node[key], 0) / startNodes.length;
  const simulation = forceSimulation().stop();
  const limitSpeed = () => {
    // d3 multiplies the speed by this factor before it moves the node
    const maxSpeed = maxStep / (1 - simulation.velocityDecay());
    simulation.nodes().forEach((node) => {
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > maxSpeed) {
        node.vx *= maxSpeed / speed;
        node.vy *= maxSpeed / speed;
      }
    });
  };
  return (
    simulation
      .force(
        'link',
        forceLink()
          .id(({ id }) => id)
          .distance(
            ({ source, target }) => source.radius + target.radius + linkGap
          )
      )
      .force('charge', forceManyBody().strength(repulsion(density)))
      .force('x', forceX(centre('x')).strength(centringStrength))
      .force('y', forceY(centre('y')).strength(centringStrength))
      .force(
        'collide',
        forceCollide(({ radius }) => radius + collisionMargin).iterations(2)
      )
      // Last, since it limits the sum of the other forces
      .force('speed limit', limitSpeed)
  );
};

// The nodes are changed by the simulation; the links are copied
const setContent = (simulation, nodes, links) => {
  const ids = new Set(nodes.map(({ id }) => id));
  // The old links may point to nodes that are gone
  simulation.force('link').links([]);
  simulation.nodes(nodes);
  simulation
    .force('link')
    .links(
      links
        .filter(
          ({ source, target }) =>
            source !== target && ids.has(source) && ids.has(target)
        )
        .map(({ source, target }) => ({ source, target }))
    );
};

// The places of the nodes that are not fixed, after one run of the forces and
// without any overlap (LLD 5.04)
export const layoutNewNodes = ({ nodes, links, density }) => {
  const all = nodes.map(({ id, x, y, radius, fixed }) => ({
    id,
    x,
    y,
    radius,
    ...(fixed && { fx: x, fy: y }),
  }));
  const simulation = createSimulation(all, density);
  setContent(simulation, all, links);
  while (simulation.alpha() >= simulation.alphaMin()) {
    simulation.tick();
  }
  resolveOverlaps(all, isCovered);
  return new Map(
    all.filter((node) => !isHeld(node)).map(({ id, x, y }) => [id, { x, y }])
  );
};

export const createLiveLayout = ({
  onUpdate,
  requestFrame,
  cancelFrame,
  now,
}) => {
  let simulation = null;
  let nodes = new Map();
  let draggedId = null;
  let frame = null;
  let lastFrameTime = null;
  let extraTicks = 0;

  const requestNextFrame = () => {
    if (frame === null) {
      frame = requestFrame(runFrame);
    }
  };

  const wake = (minAlpha) => {
    simulation.alpha(Math.max(simulation.alpha(), minAlpha));
    extraTicks = 0;
    requestNextFrame();
  };

  const runTicks = (count) => {
    for (let i = 0; i < count; i++) {
      if (draggedId === null && simulation.alpha() < simulation.alphaMin()) {
        const all = simulation.nodes();
        if (!hasOverlap(all)) {
          return true;
        }
        if (extraTicks === maxExtraTicks) {
          resolveOverlaps([...all].sort((a, b) => (a.id < b.id ? -1 : 1)));
          return true;
        }
        extraTicks++;
      }
      simulation.tick();
    }
    return false;
  };

  const runFrame = () => {
    frame = null;
    const time = now();
    const elapsed = lastFrameTime === null ? 0 : time - lastFrameTime;
    lastFrameTime = time;

    const atRest = runTicks(
      clamp(Math.round(elapsed / frameDuration), 1, maxTicksPerFrame)
    );
    if (atRest) {
      lastFrameTime = null;
    } else {
      requestNextFrame();
    }
    onUpdate(
      Object.fromEntries(
        simulation.nodes().map(({ id, x, y }) => [id, { x, y }])
      ),
      !atRest
    );
  };

  const setGraph = (newNodes, links) => {
    nodes = new Map(
      newNodes.map((node) => {
        const current = nodes.get(node.id);
        return [
          node.id,
          current
            ? Object.assign(current, { radius: node.radius })
            : { ...node },
        ];
      })
    );
    setContent(simulation, [...nodes.values()], links);
  };

  const free = (node) => {
    node.fx = null;
    node.fy = null;
  };

  const stop = () => {
    if (frame !== null) {
      cancelFrame(frame);
    }
    simulation = null;
    nodes = new Map();
    draggedId = null;
    frame = null;
    lastFrameTime = null;
    extraTicks = 0;
  };

  return {
    start: ({ nodes: startNodes, links, density }) => {
      stop();
      simulation = createSimulation(startNodes, density);
      setGraph(startNodes, links);
      wake(1);
    },

    update: ({ nodes: newNodes, links }) => {
      const sameNodes =
        newNodes.length === nodes.size &&
        newNodes.every(({ id }) => nodes.has(id));

      setGraph(newNodes, links);
      if (draggedId !== null && !nodes.has(draggedId)) {
        draggedId = null;
        simulation.alphaTarget(0);
      }
      wake(sameNodes ? 0.3 : 0.5);
    },

    setDensity: (density) => {
      simulation.force('charge').strength(repulsion(density));
      wake(0.5);
    },

    drag: (id, { x, y }) => {
      const node = nodes.get(id);
      // The node may have left the layout with its layer during the drag
      if (!node) {
        return;
      }
      draggedId = id;
      Object.assign(node, { fx: x, fy: y });
      simulation.alphaTarget(0.3);
      wake(0);
    },

    release: () => {
      draggedId = null;
      simulation.alphaTarget(0);
      wake(0.3);
    },

    unpin: (id) => {
      free(nodes.get(id));
      wake(0.3);
    },

    unpinAll: () => {
      nodes.forEach((node) => node.id !== draggedId && free(node));
      wake(0.3);
    },

    stop,
  };
};
