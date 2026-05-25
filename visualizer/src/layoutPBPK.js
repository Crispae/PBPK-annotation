import { nodeBox, semanticLayout as defaultCfg } from "./config.js";
import { classifyModel } from "./classifyModel.js";
import { normalizeToCanonicalGraph } from "./normalizeGraph.js";
import { TEMPLATE_DESCRIPTIONS } from "./bodyTemplates.js";
import { chooseScaffold } from "./chooseScaffold.js";
import { assignNodesToRegions } from "./assignRegions.js";
import { applyCollapsePolicy, chooseDisplayMode, lumpMinimalTissues } from "./collapsePolicy.js";
import { placeBodyRegions } from "./placeBodyRegions.js";
import { expandLocalMotifs } from "./expandMotifs.js";
import { computeBounds, enrichNodeGeometry } from "./geometry.js";
import { routeEdges } from "./routing/routeEdges.js";
import { buildSemanticIR, selectRepresentationProfile } from "./representationProfiles.js";
import { hasSchematicLayout, isBloodColumn, LAYOUT_MODE } from "./semanticRole.js";

/**
 * Hierarchical semantic PBPK layout: parse → classify → normalize → scaffold → expand → route.
 * @param {{ nodes: Array<object>, edges: Array<object>, model?: object }} graph
 * @param {object} [config]
 */
export async function layoutPBPK(graph, config = {}) {
  const baseCfg = { ...defaultCfg, ...config };

  const semantic = classifyModel(graph);
  const canonical = normalizeToCanonicalGraph(graph, semantic);
  const profile = selectRepresentationProfile({
    semantic,
    canonicalNodes: canonical.nodes,
    edgeCount: graph.edges?.length || 0,
  });
  const template = profile.scaffold || chooseScaffold(semantic);
  const cfg = { ...baseCfg, ...(profile.layout || {}) };
  const regions = assignNodesToRegions(canonical, template);
  const displayMode = chooseDisplayMode(semantic.nodeCount, semantic);
  const policy = applyCollapsePolicy(canonical.nodes, semantic, displayMode, cfg);

  lumpMinimalTissues(canonical.nodes, template);

  for (const node of canonical.nodes) {
    node.width = isBloodColumn(node) ? cfg.bloodColumnWidth : nodeBox.width;
    node.height = nodeBox.height;
  }

  const visibleNodes = canonical.nodes.filter((n) => !n.layoutHidden);
  applyVolumeScale(visibleNodes, cfg);
  const placement = placeBodyRegions(regions, template, visibleNodes, cfg, policy);
  const tracks = placement.tracks;
  const motifs = expandLocalMotifs(visibleNodes, canonical, semantic, displayMode, cfg);
  enrichNodeGeometry(visibleNodes);

  const nodesById = Object.fromEntries(visibleNodes.map((n) => [n.id, n]));
  const edges = await routeEdges(nodesById, canonical.edges, {
    ...cfg,
    useElk: !cfg.orthogonalOnly,
  });
  const bounds = computeBounds(visibleNodes, edges, cfg.margin);

  const layoutMode = hasSchematicLayout(visibleNodes) ? LAYOUT_MODE.schematic : LAYOUT_MODE.degraded;

  /** @type {import('./layoutIR.js').LayoutIR} */
  const layoutIR = {
    template,
    profile: {
      id: profile.id,
      confidence: profile.confidence,
      matchedBy: profile.matchedBy,
      description: profile.description,
    },
    displayMode,
    regions: summarizeRegions(regions),
    motifs,
    tracks,
    semantic,
    semanticIR: buildSemanticIR({
      semantic,
      canonicalNodes: canonical.nodes,
      canonicalEdges: edges,
      profile,
      scaffold: template,
    }),
    edges: canonical.edges.map((e) => ({ from: e.from, to: e.to })),
  };

  return {
    ...graph,
    nodes: visibleNodes,
    edges,
    bounds,
    layoutMode,
    layoutDescription: TEMPLATE_DESCRIPTIONS[template] || "Semantic PBPK layout.",
    template,
    profile: layoutIR.profile,
    displayMode,
    tracks,
    layoutIR,
    semantic,
  };
}

/**
 * Scale organ dimensions by compartment size (blood-flow / volume proxy).
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
function applyVolumeScale(nodes, cfg) {
  if (!cfg.scaleByVolume) return;
  const organs = nodes.filter((n) => !isBloodColumn(n) && n.size > 0);
  if (!organs.length) return;

  const sizes = organs.map((n) => n.size);
  const minS = Math.min(...sizes);
  const maxS = Math.max(...sizes);
  const range = maxS - minS || 1;

  for (const node of organs) {
    const t = (node.size - minS) / range;
    const scale = 0.85 + t * 0.35;
    node.width = Math.round(node.width * scale);
    node.height = Math.round(node.height * scale);
  }
}

/**
 * @param {Record<string, import('./assignRegions.js').LayoutRegion>} regions
 */
function summarizeRegions(regions) {
  return Object.values(regions)
    .filter((r) => {
      const count =
        (r.nodes?.length || 0) + (r.liver?.length || 0) + (r.portal?.length || 0);
      return count > 0;
    })
    .map((r) => ({
      id: r.id,
      type: r.type,
      children: [
        ...(r.nodes || []).map((n) => n.id),
        ...(r.liver || []).map((n) => n.id),
        ...(r.portal || []).map((n) => n.id),
      ],
    }));
}
