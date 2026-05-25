import { edgeRouting as defaultRouting } from "../config/layoutDefaults.js";
import { classifyRoute, laneGroupKey } from "./classifyRoute.js";

/**
 * @param {Record<string, object>} nodesById
 * @param {Array<{from:string,to:string}>} edges
 * @param {object} [routingCfg]
 */
export function assignLanes(nodesById, edges, routingCfg = defaultRouting) {
  const laneSpacing = routingCfg.laneSpacing;
  const maxPerChannel = routingCfg.maxPerChannel ?? 4;
  const channelLaneStep = routingCfg.channelLaneStep;

  /** @type {Map<string, Array<{from:string,to:string}>>} */
  const groups = new Map();

  for (const edge of edges) {
    const from = nodesById[edge.from];
    const to = nodesById[edge.to];
    if (!from || !to) continue;
    const routeType = classifyRoute(from, to);
    const key = laneGroupKey(routeType, from, to, edge);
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
