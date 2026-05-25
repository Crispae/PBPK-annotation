import { semanticLayout as defaultCfg } from "../config/layoutDefaults.js";
import { applyDynamicNodeSizes } from "./measureLabel.js";
import { classifyModel } from "../semantic/classifyModel.js";
import { normalizeToCanonicalGraph } from "../semantic/normalizeGraph.js";
import { assignNodesToRegions } from "../semantic/assignRegions.js";
import { hasSchematicLayout, isBloodColumn, LAYOUT_MODE } from "../semantic/roles.js";
import { templateDescription } from "./templates.js";
import { applyCollapsePolicy, chooseDisplayMode, lumpMinimalTissues } from "./policy.js";
import { placeBodyRegions } from "./placement/index.js";
import { expandLocalMotifs } from "./placement/motifs.js";
import { computeBounds, enrichNodeGeometry } from "./geometry.js";
import { routeEdges } from "../routing/routeEdges.js";
import { buildSemanticIR, resolveRoutingOptions } from "../registry/profiles.js";
import { scaffoldLayout } from "../registry/pbpkgRegistry.js";

/**
 * Profile selection from backend SHACL assignment (required).
 * @param {object} layoutAssignment
 * @param {{ semantic: object }} profileInput
 */
function resolveProfile(layoutAssignment, profileInput) {
  if (!layoutAssignment?.profileId || !layoutAssignment?.scaffold) {
    throw new Error(
      "Layout assignment is required from the SHACL backend (profileId and scaffold missing)."
    );
  }
  return {
    id: layoutAssignment.profileId,
    description: layoutAssignment.description || "Assigned by SHACL backend.",
    scaffold: layoutAssignment.scaffold,
    layout: layoutAssignment.layout || {},
    routing: layoutAssignment.routing || {},
    confidence: layoutAssignment.confidence ?? 0.9,
    matchedBy: layoutAssignment.matchedBy || [],
    features: profileInput.semantic,
    source: layoutAssignment.source || "shacl",
  };
}

/**
 * Hierarchical semantic PBPK layout: parse → classify → normalize → scaffold → expand → route.
 * @param {{ nodes: Array<object>, edges: Array<object>, model?: object }} graph
 * @param {object} config
 * @param {object} config.layoutAssignment - Required backend SHACL assignment (profileId, scaffold, layout, routing).
 */
export async function layoutPBPK(graph, config = {}) {
  if (!config.layoutAssignment) {
    throw new Error("layoutPBPK requires config.layoutAssignment from the SHACL layout API.");
  }

  const baseCfg = { ...defaultCfg, ...config };

  const semantic = classifyModel(graph);
  const canonical = normalizeToCanonicalGraph(graph, semantic);
  const profile = resolveProfile(config.layoutAssignment, {
    semantic,
    canonicalNodes: canonical.nodes,
    edgeCount: graph.edges?.length || 0,
  });
  const template = profile.scaffold;
  const registryGeometry = pickScaffoldGeometry(scaffoldLayout(template));
  const cfg = {
    ...baseCfg,
    ...registryGeometry,
    ...(profile.layout || {}),
    scaffold: template,
  };
  const routing = resolveRoutingOptions(profile.routing, config.viewerRouting);

  const regions = assignNodesToRegions(canonical, template);
  const displayMode = chooseDisplayMode(semantic.nodeCount, semantic);
  const policy = applyCollapsePolicy(canonical.nodes, semantic, displayMode, cfg);

  lumpMinimalTissues(canonical.nodes, template);

  applyDynamicNodeSizes(canonical.nodes, cfg);

  const visibleNodes = canonical.nodes.filter((n) => !n.layoutHidden);
  applyVolumeScale(visibleNodes, cfg);
  const placement = placeBodyRegions(regions, template, visibleNodes, cfg, policy);
  const tracks = placement.tracks;
  const motifs = expandLocalMotifs(visibleNodes, canonical, semantic, displayMode, cfg);
  enrichNodeGeometry(visibleNodes);

  const nodesById = Object.fromEntries(visibleNodes.map((n) => [n.id, n]));
  const edges = await routeEdges(nodesById, canonical.edges, {
    ...cfg,
    useElk: routing.elkRouting,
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
      source: profile.source,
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
    layoutDescription: templateDescription(template),
    template,
    profile: layoutIR.profile,
    displayMode,
    tracks,
    routing,
    layoutIR,
    semantic,
  };
}

/**
 * Filter the registry scaffold layout entry down to the keys consumed by the
 * layout engine.  We do not bring `regionOrder` into `cfg` because the
 * placement code reads it through `regionOrderForTemplate`.
 * @param {object} layout
 */
function pickScaffoldGeometry(layout) {
  if (!layout) return {};
  const allowed = [
    "margin",
    "titleBand",
    "bloodColumnWidth",
    "centerColumnWidth",
    "columnGap",
    "rowGap",
    "intraGap",
    "totalWidth",
    "portalSpread",
    "trackFractions",
  ];
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of allowed) {
    if (layout[key] !== undefined) out[key] = layout[key];
  }
  return out;
}

/**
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
 * @param {Record<string, import('../semantic/assignRegions.js').LayoutRegion>} regions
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
