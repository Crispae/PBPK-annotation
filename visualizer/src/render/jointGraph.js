import { dia, shapes } from "@joint/core";
import {
  applyRoutedEdges,
  captureCompartmentPositions,
  stretchConnectedLinks,
  syncLayoutNodePositions,
} from "./applyRoutes.js";
import { createCompartmentElement, createFlowLink, drawTrackBands } from "./jointCells.js";
import {
  applyHighlight,
  buildInteractivity,
  refreshLinkViews,
  setupPanZoom,
  wirePaperEvents,
} from "./jointInteraction.js";
import { computeFullGraphElkRoutes } from "../routing/elkFullGraph.js";
import { canonicalEdgesFromLayout, routeEdges, buildNodesByIdFromGraph } from "../routing/routeEdges.js";
import { defaultViewerOptions } from "../config/viewerOptions.js";

/** @typedef {import('../config/viewerOptions.js').ViewerOptions} ViewerOptions */

/** @type {{
 *   graph: dia.Graph,
 *   paper: dia.Paper,
 *   layoutGraph: object,
 *   options: ViewerOptions,
 *   rerouteTimer: ReturnType<typeof setTimeout> | null,
 *   resizeObserver: ResizeObserver | null,
 *   zoomLevel: number,
 * } | null} */
let activeView = null;

/**
 * @param {HTMLElement} mountEl
 */
function getCanvasArea(mountEl) {
  return mountEl.closest(".graph-container") ?? mountEl;
}

/**
 * @param {HTMLElement} mountEl
 */
function getCanvasSize(mountEl) {
  const area = getCanvasArea(mountEl);
  return {
    width: Math.max(area.clientWidth, 1),
    height: Math.max(area.clientHeight, 1),
  };
}

/**
 * @param {dia.Paper} paper
 * @param {dia.Graph} graph
 */
function fitPaperToContainer(paper, graph) {
  paper.scale(1, 1);
  paper.translate(0, 0);
  paper.scaleContentToFit({
    padding: 40,
    useModelGeometry: true,
    preserveAspectRatio: true,
  });
  refreshLinkViews(paper, graph);
}

/**
 * Render PBPK layout with JointJS; optional full-graph ELK and edit mode.
 * @param {HTMLElement} container
 * @param {Awaited<ReturnType<import('../layout/engine.js').layoutPBPK>>} layoutGraph
 * @param {Partial<ViewerOptions>} [viewerOptions]
 */
export async function renderJointGraph(container, layoutGraph, viewerOptions = {}) {
  disposeJointGraph();

  const options = { ...defaultViewerOptions, ...viewerOptions };
  const { nodes, edges, tracks } = layoutGraph;
  const graph = new dia.Graph({}, { cellNamespace: shapes });
  const { width, height } = getCanvasSize(container);

  const paper = new dia.Paper({
    el: container,
    model: graph,
    cellViewNamespace: shapes,
    width,
    height,
    gridSize: 1,
    drawGrid: options.editable,
    background: { color: "#ffffff" },
    defaultConnectionPoint: { name: "anchor" },
    defaultConnector: {
      name: "straight",
      args: { cornerType: "point" },
    },
    defaultRouter: null,
    snapLinks: false,
    interactive: buildInteractivity(options),
    async: true,
    frozen: true,
    sorting: dia.Paper.sorting.APPROX,
  });

  if (tracks) {
    drawTrackBands(graph, layoutGraph, tracks);
  }

  const cells = [];
  for (const node of nodes) {
    cells.push(createCompartmentElement(node));
  }
  for (const edge of edges) {
    const link = createFlowLink(edge);
    if (link) cells.push(link);
  }

  graph.resetCells(cells);

  paper.unfreeze();
  await applyLayoutRoutes(graph, layoutGraph, options);
  fitPaperToContainer(paper, graph);

  const canvasArea = getCanvasArea(container);
  const resizeObserver = new ResizeObserver(() => {
    const next = getCanvasSize(container);
    paper.setDimensions(next.width, next.height);
    fitPaperToContainer(paper, graph);
    if (activeView) activeView.zoomLevel = paper.scale().sx;
  });
  resizeObserver.observe(canvasArea);

  activeView = {
    graph,
    paper,
    layoutGraph,
    options,
    rerouteTimer: null,
    resizeObserver,
    zoomLevel: paper.scale().sx,
  };

  wirePaperEvents(paper, graph, layoutGraph, container, {
    onDragMove: (elementId) => {
      stretchConnectedLinks(graph, elementId);
      refreshLinkViews(paper, graph);
    },
    onDragEnd: (elementId) => {
      queueDragReroute(elementId);
    },
    onLinkAdjust: () => {
      if (activeView?.options.autoReroute) {
        queueDragReroute(null);
      } else {
        refreshLinkViews(paper, graph);
      }
    },
  });
  const zoomLevel = setupPanZoom(paper, graph, container, {
    fitPaperToContainer: () => fitPaperToContainer(paper, graph),
    setZoomLevel: (nextZoom) => {
      if (activeView) activeView.zoomLevel = nextZoom;
    },
    canPan: () => Boolean(activeView?.options.editable),
  });
  activeView.zoomLevel = zoomLevel;

  container.classList.toggle("is-editable", options.editable);

  return activeView;
}

/**
 * Re-run routing from current compartment positions.
 */
export async function rerouteActiveGraph() {
  if (!activeView) return;
  const { graph, layoutGraph, options, paper } = activeView;
  syncLayoutNodePositions(graph, layoutGraph);
  if (options.fullGraphElk) {
    await applyLayoutRoutes(graph, layoutGraph, options);
  } else {
    await rerouteSemantic(graph, layoutGraph, options);
  }
  refreshLinkViews(paper, graph);
}

/**
 * @param {dia.Graph} graph
 * @param {object} layoutGraph
 * @param {ViewerOptions} options
 */
async function applyLayoutRoutes(graph, layoutGraph, options) {
  if (options.fullGraphElk) {
    const semanticPositions = captureCompartmentPositions(graph);
    const routes = await computeFullGraphElkRoutes(graph, semanticPositions);
    if (applyRoutedEdges(graph, routes) > 0) return;
    console.warn("Full-graph ELK returned no routes; falling back to PBPK semantic routing.");
  }

  if (options.elkRouting) {
    await rerouteSemantic(graph, layoutGraph, options);
    return;
  }

  applyRoutedEdges(
    graph,
    layoutGraph.edges.map((edge) => ({ ...edge, routedBy: edge.routedBy ?? "layout" }))
  );
}

/**
 * Recompute routes from live compartment positions.
 * @param {dia.Graph} graph
 * @param {object} layoutGraph
 * @param {ViewerOptions} options
 */
async function rerouteSemantic(graph, layoutGraph, options) {
  const nodesById = buildNodesByIdFromGraph(graph, layoutGraph.nodes);
  const canonicalEdges = canonicalEdgesFromLayout(layoutGraph);
  const useElk = options.elkRouting ?? layoutGraph.routing?.elkRouting ?? false;
  const routes = await routeEdges(nodesById, canonicalEdges, { useElk });
  const applied = applyRoutedEdges(graph, routes);
  if (applied === 0 && routes.some((route) => route.points?.length >= 2)) {
    console.warn("Re-route produced routes but none were applied to links.");
  }
  layoutGraph.edges = routes;
}

/**
 * Defer re-routing until JointJS commits the final drag position.
 * @param {string | null} elementId
 */
function queueDragReroute(elementId) {
  if (!activeView?.options.editable) return;
  if (activeView.rerouteTimer) clearTimeout(activeView.rerouteTimer);
  activeView.rerouteTimer = setTimeout(() => {
    if (!activeView) return;
    activeView.rerouteTimer = null;
    requestAnimationFrame(() => {
      finishDragReroute(elementId).catch((err) => console.warn("Re-route failed:", err));
    });
  }, 16);
}

/**
 * @param {string | null} elementId
 */
async function finishDragReroute(elementId) {
  if (!activeView) return;
  const { graph, layoutGraph, options, paper } = activeView;
  syncLayoutNodePositions(graph, layoutGraph);

  if (options.autoReroute) {
    await rerouteActiveGraph();
  } else if (elementId) {
    stretchConnectedLinks(graph, elementId);
    refreshLinkViews(paper, graph);
    return;
  }

  refreshLinkViews(paper, graph);
}

/**
 * @param {Partial<ViewerOptions>} patch
 */
export async function applyViewerOptions(patch) {
  if (!activeView) return;
  const next = { ...activeView.options, ...patch };
  activeView.options = next;
  activeView.paper.setInteractivity(buildInteractivity(next));

  const container = activeView.paper.el.parentElement;
  if (container) {
    container.classList.toggle("is-editable", next.editable);
  }

  if (patch.elkRouting !== undefined || patch.fullGraphElk !== undefined) {
    await rerouteActiveGraph();
  }
}

/**
 * @returns {Record<string, { x: number, y: number, width?: number, height?: number }> | null}
 */
export function getLiveCompartmentPositions() {
  if (!activeView) return null;
  return captureCompartmentPositions(activeView.graph);
}

export function setHighlight(nodeId) {
  if (!activeView) return;
  applyHighlight(activeView.paper, activeView.graph, nodeId);
}

export function disposeJointGraph() {
  if (!activeView) return;
  if (activeView.rerouteTimer) clearTimeout(activeView.rerouteTimer);
  activeView.resizeObserver?.disconnect();
  activeView.paper.remove();
  activeView.graph.clear();
  activeView = null;
}

export function getActivePaper() {
  return activeView?.paper ?? null;
}
