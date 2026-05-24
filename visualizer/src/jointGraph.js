import { dia, shapes } from "@joint/core";
import { recomputeAndApplyRoutes } from "./applySemanticRoutes.js";
import {
  applyEdgePointsToLink,
  applyFullGraphElkRoutes,
  captureCompartmentPositions,
} from "./jointElk.js";
import { colors, paletteFor } from "./palette.js";
import { defaultViewerOptions } from "./viewerOptions.js";

/** @typedef {import('./viewerOptions.js').ViewerOptions} ViewerOptions */

/** @type {{
 *   graph: dia.Graph,
 *   paper: dia.Paper,
 *   layoutGraph: object,
 *   options: ViewerOptions,
 *   rerouteTimer: ReturnType<typeof setTimeout> | null,
 *   resizeObserver: ResizeObserver | null,
 * } | null} */
let activeView = null;
let pendingRenderDebug = false;

function debugArrowRender(location, message, data, hypothesisId) {
  // #region agent log
  fetch('http://127.0.0.1:7521/ingest/610e6ca4-81e6-4321-bde2-5e4406e118d0',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'6c689a'},body:JSON.stringify({sessionId:'6c689a',runId:'render-check',hypothesisId,location,message,data,timestamp:Date.now()})}).catch(()=>{});
  // #endregion
}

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
 * @param {ViewerOptions} options
 */
function buildInteractivity(options) {
  if (!options.editable) return false;

  return (/** @type {dia.CellView} */ cellView) => {
    const model = cellView.model;
    if (String(model.id).startsWith("__")) return false;
    if (model.isLink()) {
      return { labelMove: true };
    }
    return { elementMove: true };
  };
}

/**
 * Render PBPK layout with JointJS; optional full-graph ELK and edit mode.
 * @param {HTMLElement} container
 * @param {Awaited<ReturnType<import('./layoutPBPK.js').layoutPBPK>>} layoutGraph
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
    defaultConnector: { name: "normal" },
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

  wirePaperEvents(paper, layoutGraph, options, container);
  const zoomLevel = setupPanZoom(paper, graph, container);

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
    zoomLevel,
  };

  if (options.editable) {
    container.classList.add("is-editable");
  } else {
    container.classList.remove("is-editable");
  }

  return activeView;
}

/**
 * Re-run PBPK orthogonal routing from current compartment positions.
 */
export async function rerouteActiveGraph() {
  if (!activeView) return;
  const { graph, layoutGraph, options, paper } = activeView;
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
    await applyFullGraphElkRoutes(graph, semanticPositions);
  }

  for (const edge of layoutGraph.edges) {
    const link = graph.getCell(edgeKey(edge));
    if (!link?.isLink() || edge.points?.length < 2) continue;
    if (options.fullGraphElk && link.get("pbpkRoute")?.length >= 2) continue;
    applyEdgePointsToLink(link, edge.points, edge.labelPoint);
  }
}

/**
 * Recompute routes from live compartment positions (PBPK templates ± per-edge ELK).
 * @param {dia.Graph} graph
 * @param {object} layoutGraph
 * @param {ViewerOptions} options
 */
async function rerouteSemantic(graph, layoutGraph, options) {
  const canonicalEdges = layoutGraph.edges.map((e) => ({
    from: e.from,
    to: e.to,
    reactions: e.reactions,
    reversible: e.reversible,
  }));
  layoutGraph.edges = await recomputeAndApplyRoutes(
    graph,
    layoutGraph.nodes,
    canonicalEdges,
    { useElk: options.elkRouting }
  );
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

/**
 * @param {dia.Paper} paper
 * @param {dia.Graph} graph
 * @param {HTMLElement} container
 */
function setupPanZoom(paper, graph, container) {
  let zoomLevel = paper.scale().sx;

  const zoomIn = () => {
    zoomLevel = Math.min(3, zoomLevel + 0.15);
    paper.scale(zoomLevel, zoomLevel);
    if (activeView) activeView.zoomLevel = zoomLevel;
  };
  const zoomOut = () => {
    zoomLevel = Math.max(0.25, zoomLevel - 0.15);
    paper.scale(zoomLevel, zoomLevel);
    if (activeView) activeView.zoomLevel = zoomLevel;
  };
  const zoomFit = () => {
    fitPaperToContainer(paper, graph);
    zoomLevel = paper.scale().sx;
    if (activeView) activeView.zoomLevel = zoomLevel;
  };

  container.dispatchEvent(
    new CustomEvent("paper-controls-ready", {
      bubbles: true,
      detail: { zoomIn, zoomOut, zoomFit },
    })
  );

  paper.on("blank:pointerdown", (evt) => {
    if (!activeView?.options.editable) return;
    const translate = paper.translate();
    evt.data = {
      tx: translate.tx,
      ty: translate.ty,
      clientX: evt.clientX,
      clientY: evt.clientY,
    };
  });

  paper.on("blank:pointermove", (evt) => {
    if (!activeView?.options.editable || !evt.data) return;
    const dx = evt.clientX - evt.data.clientX;
    const dy = evt.clientY - evt.data.clientY;
    paper.translate(evt.data.tx + dx, evt.data.ty + dy);
  });

  return zoomLevel;
}

/**
 * @param {dia.Paper} paper
 * @param {object} layoutGraph
 * @param {ViewerOptions} options
 * @param {HTMLElement} mountEl
 */
function wirePaperEvents(paper, layoutGraph, options, mountEl) {
  const nodesById = Object.fromEntries(layoutGraph.nodes.map((n) => [n.id, n]));

  const scheduleReroute = () => {
    if (!options.autoReroute || !activeView) return;
    if (activeView.rerouteTimer) clearTimeout(activeView.rerouteTimer);
    activeView.rerouteTimer = setTimeout(() => {
      activeView.rerouteTimer = null;
      rerouteActiveGraph().catch((err) => console.warn("Re-route failed:", err));
    }, 280);
  };

  paper.on("element:mouseenter", (view) => {
    const id = view.model.id;
    if (String(id).startsWith("__")) return;
    mountEl.dispatchEvent(
      new CustomEvent("node-hover", { bubbles: true, detail: { node: nodesById[id] } })
    );
  });

  paper.on("element:mouseleave", () => {
    mountEl.dispatchEvent(new CustomEvent("node-leave", { bubbles: true }));
  });

  paper.on("element:pointerclick", (view) => {
    const id = view.model.id;
    if (String(id).startsWith("__")) return;
    mountEl.dispatchEvent(
      new CustomEvent("node-select", { bubbles: true, detail: { node: nodesById[id] } })
    );
  });

  paper.on("element:pointerup", () => {
    scheduleReroute();
  });

  paper.on("link:pointerup", () => {
    scheduleReroute();
  });
}

function edgeKey(edge) {
  return `flow:${edge.from}->${edge.to}`;
}

/**
 * Force link views to recompute anchors after route application.
 * @param {dia.Paper} paper
 * @param {dia.Graph} graph
 */
function refreshLinkViews(paper, graph) {
  for (const link of graph.getLinks()) {
    const view = link.findView(paper);
    if (view) view.requestUpdate();
  }
  scheduleRenderedLinkDebug(paper, graph);
}

/**
 * Capture the browser-rendered SVG path after JointJS view updates.
 * @param {dia.Paper} paper
 * @param {dia.Graph} graph
 */
function scheduleRenderedLinkDebug(paper, graph) {
  if (pendingRenderDebug) return;
  pendingRenderDebug = true;
  requestAnimationFrame(() => {
    pendingRenderDebug = false;
    debugArrowRender("jointGraph.js:rendered-links", "rendered SVG link paths", {
      links: graph.getLinks().slice(0, 30).map((link) => {
        const view = link.findView(paper);
        const line = view?.el.querySelector('[joint-selector="line"], .connection');
        const wrapper = view?.el.querySelector('[joint-selector="wrapper"], .connection-wrap');
        return {
          linkId: String(link.id),
          routeType: link.get("pbpkData")?.routeType,
          pbpkRoute: link.get("pbpkRoute"),
          vertices: link.get("vertices"),
          source: link.get("source"),
          target: link.get("target"),
          line: describePathElement(line),
          wrapper: describePathElement(wrapper),
          viewClass: view?.el.getAttribute("class"),
        };
      }),
    }, "H5,H6,H7");
  });
}

/**
 * @param {Element | null | undefined} el
 */
function describePathElement(el) {
  if (!el) return null;
  const path = /** @type {SVGPathElement} */ (el);
  let samples = null;
  if (typeof path.getTotalLength === "function" && typeof path.getPointAtLength === "function") {
    try {
      const length = path.getTotalLength();
      samples = {
        length,
        start: path.getPointAtLength(0),
        nearStart: path.getPointAtLength(Math.min(12, length)),
        nearEnd: path.getPointAtLength(Math.max(0, length - 12)),
        end: path.getPointAtLength(length),
      };
    } catch {
      samples = null;
    }
  }
  return {
    tagName: el.tagName,
    className: el.getAttribute("class"),
    d: el.getAttribute("d"),
    markerStart: el.getAttribute("marker-start"),
    markerEnd: el.getAttribute("marker-end"),
    strokeLinejoin: el.getAttribute("stroke-linejoin"),
    strokeLinecap: el.getAttribute("stroke-linecap"),
    samples,
  };
}

function createCompartmentElement(node) {
  const palette = paletteFor(node);
  const isBlood = node.semanticRole === "venous" || node.semanticRole === "arterial";
  const title = node.id;
  const subtitle = truncate(node.ontologyLabel || node.label, 28);

  if (isBlood) {
    return new shapes.standard.Rectangle({
      id: node.id,
      position: { x: node.x, y: node.y },
      size: { width: node.width, height: node.height },
      attrs: {
        root: { class: "compartment-box blood-pool" },
        body: {
          fill: palette.fill,
          stroke: palette.stroke,
          strokeWidth: 2,
          rx: 4,
          ry: 4,
        },
        label: {
          text: node.ontologyLabel || node.label || title,
          fill: palette.text,
          fontSize: 13,
          fontFamily: "system-ui, sans-serif",
          fontWeight: 600,
          transform: "rotate(-90,calc(w/2),calc(h/2))",
          textAnchor: "middle",
          textVerticalAnchor: "middle",
          x: "calc(w/2)",
          y: "calc(h/2)",
        },
      },
    });
  }

  const lines = [title, subtitle];
  if (node.ontologyClass) lines.push(node.ontologyClass);

  return new shapes.standard.Rectangle({
    id: node.id,
    position: { x: node.x, y: node.y },
    size: { width: node.width, height: node.height },
    attrs: {
      root: { class: "compartment-box" },
      body: {
        fill: palette.fill,
        stroke: palette.stroke,
        strokeWidth: 2,
        rx: 8,
        ry: 8,
      },
      label: {
        text: lines.join("\n"),
        fill: palette.text,
        fontSize: 11,
        fontFamily: "system-ui, sans-serif",
        fontWeight: 600,
        lineHeight: "1.35em",
        textWrap: { width: Math.max(40, node.width - 16), height: Math.max(24, node.height - 12), ellipsis: true },
        x: "calc(w/2)",
        y: "calc(h/2)",
        textAnchor: "middle",
        textVerticalAnchor: "middle",
      },
    },
  });
}

function createFlowLink(edge) {
  const labelText = formatEdgeLabel(edge);

  const link = new shapes.standard.Link({
    id: edgeKey(edge),
    source: { id: edge.from },
    target: { id: edge.to },
    attrs: {
      root: { class: "edge-path" },
      line: {
        connection: true,
        stroke: colors.edge,
        strokeWidth: 1.5,
        strokeLinejoin: "miter",
        strokeLinecap: "butt",
        targetMarker: {
          type: "path",
          d: "M 0 0 L 8 4 L 0 8 z",
          fill: colors.edge,
        },
      },
      wrapper: {
        connection: true,
        strokeWidth: 10,
        strokeOpacity: 0,
        strokeLinejoin: "miter",
      },
    },
  });

  if (edge.reversible) {
    link.attr("line/sourceMarker", {
      type: "path",
      d: "M 0 0 L 0 8 L 8 4 z",
      fill: colors.edge,
    });
  }

  if (labelText) {
    link.appendLabel({
      size: { width: 56, height: 18 },
      attrs: {
        text: {
          text: labelText,
          fill: colors.edgeLabel,
          fontSize: 10,
          fontFamily: "system-ui, sans-serif",
        },
        rect: {
          fill: "#ffffff",
          stroke: "none",
          opacity: 0.9,
        },
      },
      position: 0.5,
    });
  }

  link.set("pbpkData", { routeType: edge.routeType, reactions: edge.reactions });
  return link;
}

function drawTrackBands(graph, layoutGraph, tracks) {
  const centerNodes = layoutGraph.nodes.filter(
    (n) => n.role !== "venous" && n.role !== "arterial"
  );
  if (!centerNodes.length) return;

  const pad = 8;
  const minY = Math.min(...centerNodes.map((n) => n.y)) - pad;
  const maxY = Math.max(...centerNodes.map((n) => n.y + n.height)) + pad;
  const bw = layoutGraph.nodes.find((n) => n.role === "venous")?.width ?? 52;

  const venous = layoutGraph.nodes.find((n) => n.role === "venous");
  if (venous) {
    graph.addCell(
      new shapes.standard.Rectangle({
        id: "__track_venous",
        position: { x: tracks.venousX - pad, y: minY },
        size: { width: bw + pad * 2, height: maxY - minY },
        z: -2,
        attrs: {
          body: { fill: colors.venous.fill, stroke: "none", opacity: 0.35 },
        },
      })
    );
  }

  const arterial = layoutGraph.nodes.find((n) => n.role === "arterial");
  if (arterial) {
    graph.addCell(
      new shapes.standard.Rectangle({
        id: "__track_arterial",
        position: { x: tracks.arterialX - pad, y: minY },
        size: { width: bw + pad * 2, height: maxY - minY },
        z: -2,
        attrs: {
          body: { fill: colors.arterial.fill, stroke: "none", opacity: 0.35 },
        },
      })
    );
  }
}

export function setHighlight(nodeId) {
  if (!activeView) return;
  const { paper, graph } = activeView;

  graph.getElements().forEach((el) => {
    if (String(el.id).startsWith("__")) return;
    const view = el.findView(paper);
    if (!view) return;
    view.el.classList.toggle("dimmed", Boolean(nodeId && el.id !== nodeId));
  });

  graph.getLinks().forEach((link) => {
    const view = link.findView(paper);
    if (!view) return;
    const src = link.source();
    const tgt = link.target();
    const srcId = typeof src === "object" ? src.id : src;
    const tgtId = typeof tgt === "object" ? tgt.id : tgt;
    const incident = nodeId && (srcId === nodeId || tgtId === nodeId);
    view.el.classList.toggle("highlight", Boolean(incident));
    view.el.classList.toggle("dimmed", Boolean(nodeId && !incident));
    if (incident) {
      link.attr("line/stroke", colors.edgeHighlight);
      link.attr("line/strokeWidth", 2.5);
    } else if (!nodeId) {
      link.attr("line/stroke", colors.edge);
      link.attr("line/strokeWidth", 1.5);
    }
  });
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

function formatEdgeLabel(edge) {
  if (!edge.reactions?.length) return "";
  const first = edge.reactions[0];
  if (edge.reactions.length === 1) return edge.reversible ? `${first} ↔` : first;
  return edge.reversible ? `${first},+${edge.reactions.length - 1} ↔` : `${first},+${edge.reactions.length - 1}`;
}

function truncate(text, max) {
  if (!text || text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}
