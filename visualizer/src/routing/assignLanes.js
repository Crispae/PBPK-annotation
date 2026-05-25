import { edgeRouting as defaultRouting } from "../config/layoutDefaults.js";
import { classifyRoute, laneGroupKey } from "./classifyRoute.js";

/**
 * Route templates whose paths between a given pair of nodes share the same
 * corridor regardless of direction (i.e. the corridor only depends on the
 * *pair*, not on which side is the source).  Multi-edges in these templates
 * should be staggered against each other so the parallel lines fan out.
 *
 * Blood↔organ routes are intentionally NOT in this set: an arterial→organ
 * edge enters the organ on the arterial side, while an organ→arterial edge
 * leaves on the same side but is staggered along a different bus already
 * handled by `laneGroupKey`.  Forcing those into a shared "pair:" group
 * would misalign the offsets and let edges drift through nearby boxes.
 */
const CORRIDOR_SHARING_ROUTES = new Set([
  "organ_to_organ",
  "other",
  "portal_to_liver",
  "gi_absorption",
  "bile_loop",
  "lymph_return",
]);

/**
 * @param {Record<string, object>} nodesById
 * @param {Array<{from:string,to:string}>} edges
 * @param {object} [routingCfg]
 */
export function assignLanes(nodesById, edges, routingCfg = defaultRouting) {
  const laneSpacing = routingCfg.laneSpacing;
  const maxPerChannel = routingCfg.maxPerChannel ?? 4;
  const channelLaneStep = routingCfg.channelLaneStep;

  // Resolve each edge's route type once and cache it.
  /** @type {Map<{from:string,to:string}, string>} */
  const edgeRouteType = new Map();
  for (const edge of edges) {
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    if (!from || !to) continue;
    edgeRouteType.set(edge, classifyRoute(from, to));
  }

  // Pre-pass: count true multi-edges between the same canonical (undirected)
  // pair, but ONLY for route templates whose corridor is direction-independent.
  // Twins like J7 (LiverIC → LiverVC) + J8 (LiverVC → LiverIC) end up sharing a
  // lane group so they fan into distinct lateral lanes; arterial↔organ siblings
  // never trigger the pair branch and keep their original bus staggering.
  /** @type {Map<string, number>} */
  const pairCounts = new Map();
  for (const edge of edges) {
    const routeType = edgeRouteType.get(edge);
    if (!routeType || !CORRIDOR_SHARING_ROUTES.has(routeType)) continue;
    const key = canonicalPairKey(edge.from, edge.to);
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }

  /** @type {Map<string, Array<{from:string,to:string}>>} */
  const groups = new Map();

  for (const edge of edges) {
    const routeType = edgeRouteType.get(edge);
    if (!routeType) continue;
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    const pairKey = canonicalPairKey(edge.from, edge.to);
    const usePairGroup =
      CORRIDOR_SHARING_ROUTES.has(routeType) && (pairCounts.get(pairKey) ?? 0) > 1;
    const key = usePairGroup ? `pair:${pairKey}` : laneGroupKey(routeType, from, to, edge);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(edge);
  }

  /** @type {Map<{from:string,to:string}, {laneOffset:number, channelOffset:number, index:number, count:number}>} */
  const laneMap = new Map();

  for (const group of groups.values()) {
    group.sort((a, b) => nodeCY(nodesById, a) - nodeCY(nodesById, b));
    group.forEach((edge, index) => {
      laneMap.set(edge, {
        index,
        count: group.length,
        laneOffset: (index - (group.length - 1) / 2) * laneSpacing,
        channelOffset: Math.floor(index / maxPerChannel) * channelLaneStep,
      });
    });
  }

  return laneMap;
}

/**
 * @param {Record<string, object>} nodesById
 * @param {{from:string,to:string}} edge
 */
function nodeCY(nodesById, edge) {
  const from = nodesById[edge.from];
  const to = nodesById[edge.to];
  const routeType = classifyRoute(from, to);
  if (routeType === "arterial_to_organ") return centerY(to);
  if (routeType === "organ_to_arterial") return centerY(from);
  if (routeType === "organ_to_venous") return centerY(from);
  if (routeType === "portal_to_liver") return centerY(from);
  if (routeType === "venous_to_lung") return centerY(to);
  if (routeType === "lung_to_arterial") return centerY(from);
  return centerY(from) * 1000 + centerY(to);
}

/** @param {object} node */
function centerY(node) {
  return node.cy ?? node.y + node.height / 2;
}

/**
 * @param {string} a
 * @param {string} b
 */
function canonicalPairKey(a, b) {
  return a < b ? `${a}<->${b}` : `${b}<->${a}`;
}
