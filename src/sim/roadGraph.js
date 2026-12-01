/**
 * Deterministic Road Graph (lanes, intersections, highway, South Bridge)
 * + A* shortest-path GPS routing and road-snap recovery.
 * Pure module: zero DOM, zero WebGL.
 */
import { DISTRICTS } from './districts.js';

export function buildRoadGraph() {
  const nodes = [
    // Harbor & Riva Waterfront Avenue (z = 22)
    { id: 'h_west', x: -320, z: 22, district: 'harbor' },
    { id: 'h_center', x: -20, z: 22, district: 'harbor' },
    { id: 'h_east', x: 240, z: 22, district: 'harbor' },
    { id: 'bridge_n', x: 340, z: 22, district: 'industrial' },

    // Old Town Boulevard & Plaza Perimeter (z = -120, -250)
    { id: 'ot_sw', x: -240, z: -120, district: 'old_town' },
    { id: 'ot_mid', x: -20, z: -120, district: 'old_town' },
    { id: 'ot_se', x: 240, z: -120, district: 'old_town' },
    { id: 'ot_nw', x: -240, z: -265, district: 'old_town' },
    { id: 'ot_ne', x: 240, z: -265, district: 'old_town' },

    // Hillside (Brdo) Coastal Highway & Serpentine Loop
    { id: 'hs_south', x: -460, z: -40, district: 'hillside' },
    { id: 'hs_mid', x: -480, z: -265, district: 'hillside' },
    { id: 'hs_north', x: -480, z: -520, district: 'hillside' },
    { id: 'hs_ridge', x: -120, z: -520, district: 'hillside' },
    { id: 'hs_east', x: 260, z: -460, district: 'hillside' },

    // Industrial Port Grid
    { id: 'ind_nw', x: 340, z: -220, district: 'industrial' },
    { id: 'ind_ne', x: 680, z: -220, district: 'industrial' },
    { id: 'ind_se', x: 680, z: 40, district: 'industrial' },
    { id: 'ind_sw', x: 340, z: 95, district: 'industrial' },

    // South Bridge & Lighthouse Island
    { id: 'bridge_s', x: 340, z: 390, district: 'island' },
    { id: 'isl_dock', x: 380, z: 445, district: 'island' },
    { id: 'isl_light', x: 455, z: 585, district: 'island' },
  ];

  const rawEdges = [
    // Harbor Riva
    ['h_west', 'h_center', { width: 10, lanes: 2, highway: false }],
    ['h_center', 'h_east', { width: 10, lanes: 2, highway: false }],
    ['h_east', 'bridge_n', { width: 11, lanes: 2, highway: true }],

    // Old Town connectors
    ['h_west', 'ot_sw', { width: 8, lanes: 2 }],
    ['h_center', 'ot_mid', { width: 8, lanes: 2, oneWay: false }],
    ['h_east', 'ot_se', { width: 8, lanes: 2 }],
    ['ot_sw', 'ot_mid', { width: 8, lanes: 2 }],
    ['ot_mid', 'ot_se', { width: 8, lanes: 2 }],
    ['ot_sw', 'ot_nw', { width: 8, lanes: 2 }],
    ['ot_se', 'ot_ne', { width: 8, lanes: 2 }],
    ['ot_nw', 'ot_ne', { width: 11, lanes: 2, highway: true }],

    // Hillside & Coastal Highway loop
    ['h_west', 'hs_south', { width: 11, lanes: 2, highway: true }],
    ['hs_south', 'hs_mid', { width: 11, lanes: 2, highway: true }],
    ['hs_mid', 'ot_nw', { width: 10, lanes: 2, highway: true }],
    ['hs_mid', 'hs_north', { width: 9, lanes: 2 }],
    ['hs_north', 'hs_ridge', { width: 9, lanes: 2 }],
    ['hs_ridge', 'hs_east', { width: 11, lanes: 2, highway: true }],
    ['hs_east', 'ot_ne', { width: 11, lanes: 2, highway: true }],
    ['hs_east', 'ind_ne', { width: 11, lanes: 2, highway: true }],

    // Industrial Port
    ['ot_se', 'ind_nw', { width: 10, lanes: 2 }],
    ['ot_ne', 'ind_nw', { width: 11, lanes: 2, highway: true }],
    ['ind_nw', 'ind_ne', { width: 10, lanes: 2 }],
    ['ind_ne', 'ind_se', { width: 10, lanes: 2 }],
    ['ind_se', 'ind_sw', { width: 10, lanes: 2 }],
    ['ind_nw', 'bridge_n', { width: 10, lanes: 2 }],
    ['bridge_n', 'ind_sw', { width: 11, lanes: 2, highway: true }],

    // South Bridge -> Lighthouse Island
    ['ind_sw', 'bridge_s', { width: 11, lanes: 2, highway: true, isBridge: true }],
    ['bridge_s', 'isl_dock', { width: 8, lanes: 2 }],
    ['isl_dock', 'isl_light', { width: 7, lanes: 2 }],
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map(nodes.map((n) => [n.id, []]));
  const edges = [];

  for (let i = 0; i < rawEdges.length; i++) {
    const [aId, bId, opts] = rawEdges[i];
    const a = nodeMap.get(aId);
    const b = nodeMap.get(bId);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const edge = {
      id: `e_${i}`,
      from: aId,
      to: bId,
      length,
      width: opts.width || 9,
      lanes: opts.lanes || 2,
      highway: Boolean(opts.highway),
      isBridge: Boolean(opts.isBridge),
      oneWay: Boolean(opts.oneWay),
    };
    edges.push(edge);
    adj.get(aId).push({ to: bId, edge, weight: length });
    if (!edge.oneWay) {
      adj.get(bId).push({ to: aId, edge, weight: length });
    }
  }

  return { nodes, nodeMap, edges, adj };
}

export function findNearestNode(graph, x, z) {
  let best = null;
  let bestDist = Infinity;
  for (const n of graph.nodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}

/**
 * Snap an arbitrary world coordinate onto the nearest road edge centerline.
 */
export function snapToNearestRoad(graph, x, z) {
  let bestX = x;
  let bestZ = z;
  let bestDist = Infinity;
  let bestHeading = 0;

  for (const e of graph.edges) {
    const a = graph.nodeMap.get(e.from);
    const b = graph.nodeMap.get(e.to);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestZ = pz;
      bestHeading = Math.atan2(dx, dz);
    }
  }
  return { x: bestX, z: bestZ, dist: bestDist, heading: bestHeading };
}

/**
 * A* GPS pathfinder returning array of { x, z, nodeId }.
 */
export function findRoute(graph, startX, startZ, endX, endZ) {
  const startNode = findNearestNode(graph, startX, startZ);
  const goalNode = findNearestNode(graph, endX, endZ);
  if (!startNode || !goalNode) return [];
  if (startNode.id === goalNode.id) {
    return [{ x: startNode.x, z: startNode.z, nodeId: startNode.id }, { x: endX, z: endZ }];
  }

  const open = new Set([startNode.id]);
  const cameFrom = new Map();
  const gScore = new Map([[startNode.id, 0]]);
  const fScore = new Map([
    [startNode.id, Math.hypot(goalNode.x - startNode.x, goalNode.z - startNode.z)],
  ]);

  while (open.size > 0) {
    let currentId = null;
    let lowestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        currentId = id;
      }
    }

    if (currentId === goalNode.id) {
      const path = [];
      let cur = currentId;
      while (cur) {
        const n = graph.nodeMap.get(cur);
        path.push({ x: n.x, z: n.z, nodeId: n.id });
        cur = cameFrom.get(cur);
      }
      path.reverse();
      path.push({ x: endX, z: endZ });
      return path;
    }

    open.delete(currentId);
    const curG = gScore.get(currentId) ?? Infinity;
    for (const nbr of graph.adj.get(currentId) || []) {
      const tentG = curG + nbr.weight;
      if (tentG < (gScore.get(nbr.to) ?? Infinity)) {
        cameFrom.set(nbr.to, currentId);
        gScore.set(nbr.to, tentG);
        const nbNode = graph.nodeMap.get(nbr.to);
        fScore.set(nbr.to, tentG + Math.hypot(goalNode.x - nbNode.x, goalNode.z - nbNode.z));
        open.add(nbr.to);
      }
    }
  }

  return [];
}

/**
 * Verify all 5 districts are mutually reachable from Harbor center.
 */
export function verifyDistrictConnectivity(graph) {
  const visited = new Set();
  const queue = ['h_center'];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const nbr of graph.adj.get(cur) || []) {
      if (!visited.has(nbr.to)) queue.push(nbr.to);
    }
  }
  const reachedDistricts = new Set();
  for (const id of visited) {
    reachedDistricts.add(graph.nodeMap.get(id).district);
  }
  return Object.keys(DISTRICTS).every((d) => reachedDistricts.has(d));
}
