/**
 * Layout intermediate representation — biology + visualization state.
 * @typedef {object} LayoutIR
 * @property {string} template
 * @property {{ id: string, confidence: number, matchedBy: string[], description: string }} profile
 * @property {string} displayMode
 * @property {Array<{id:string,type:string,children:string[]}>} regions
 * @property {Record<string, string>} motifs
 * @property {object|null} tracks
 * @property {object} semantic
 * @property {{
 *   schemaVersion: string,
 *   scaffold: string,
 *   profile: { id: string, confidence: number, matchedBy: string[] },
 *   graphStats: {
 *     nodeCount: number,
 *     edgeCount: number,
 *     mappedNodeCount: number,
 *     unmappedNodeCount: number,
 *     mappingCoverage: number
 *   },
 *   nodeRoleCounts: Record<string, number>,
 *   nodeSemanticTypeCounts: Record<string, number>,
 *   edgeRouteClassCounts: Record<string, number>,
 *   semanticFlags: Record<string, unknown>
 * }} semanticIR
 * @property {Array<{from:string,to:string}>} edges
 */

export {};
