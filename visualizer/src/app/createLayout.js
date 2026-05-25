import { layoutPBPK } from "../layout/engine.js";

/**
 * Deterministic semantic PBPK layout pipeline.
 * @param {{ nodes: Array<object>, edges: Array<object>, model?: object }} graph
 * @param {object} [config]
 */
export async function createLayout(graph, config = {}) {
  return layoutPBPK(graph, config);
}

export { layoutPBPK };
