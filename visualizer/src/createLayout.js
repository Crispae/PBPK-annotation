import { layoutPBPK } from "./layoutPBPK.js";

/**
 * Deterministic semantic PBPK layout pipeline.
 * Node placement: semantic engine. Edge routing: ELK + PBPK circulation templates.
 * @param {{ nodes: Array<object>, edges: Array<object>, model?: object }} graph
 * @param {object} [config]
 */
export async function createLayout(graph, config = {}) {
  return layoutPBPK(graph, config);
}
