import { colors } from "../config/palette.js";

/**
 * @param {import('../viewerOptions.js').ViewerOptions} options
 */
export function buildInteractivity(options) {
  if (!options.editable) return false;

  return (/** @type {import('@joint/core').dia.CellView} */ cellView) => {
    const model = cellView.model;
    if (String(model.id).startsWith("__")) return false;
    if (model.isLink()) {
      return { labelMove: true };
    }
    return { elementMove: true };
  };
}

/**
 * @param {import('@joint/core').dia.Paper} paper
 * @param {import('@joint/core').dia.Graph} graph
 */
export function refreshLinkViews(paper, graph) {
  for (const link of graph.getLinks()) {
    const view = link.findView(paper);
    if (view) view.requestUpdate();
  }
}

/**
 * @param {import('@joint/core').dia.Paper} paper
 * @param {import('@joint/core').dia.Graph} graph
 * @param {HTMLElement} container
 * @param {{ fitPaperToContainer: () => void, setZoomLevel: (zoomLevel: number) => void, canPan?: () => boolean }} callbacks
 */
export function setupPanZoom(paper, graph, container, callbacks) {
  let zoomLevel = paper.scale().sx;

  const zoomIn = () => {
    zoomLevel = Math.min(3, zoomLevel + 0.15);
    paper.scale(zoomLevel, zoomLevel);
    callbacks.setZoomLevel(zoomLevel);
  };
  const zoomOut = () => {
    zoomLevel = Math.max(0.25, zoomLevel - 0.15);
    paper.scale(zoomLevel, zoomLevel);
    callbacks.setZoomLevel(zoomLevel);
  };
  const zoomFit = () => {
    callbacks.fitPaperToContainer();
    zoomLevel = paper.scale().sx;
    callbacks.setZoomLevel(zoomLevel);
  };

  container.dispatchEvent(
    new CustomEvent("paper-controls-ready", {
      bubbles: true,
      detail: { zoomIn, zoomOut, zoomFit },
    })
  );

  paper.on("blank:pointerdown", (evt) => {
    if (callbacks.canPan && !callbacks.canPan()) return;
    const translate = paper.translate();
    evt.data = {
      tx: translate.tx,
      ty: translate.ty,
      clientX: evt.clientX,
      clientY: evt.clientY,
    };
  });

  paper.on("blank:pointermove", (evt) => {
    if (callbacks.canPan && !callbacks.canPan()) return;
    if (!evt.data) return;
    const dx = evt.clientX - evt.data.clientX;
    const dy = evt.clientY - evt.data.clientY;
    paper.translate(evt.data.tx + dx, evt.data.ty + dy);
  });

  return zoomLevel;
}

/**
 * @param {import('@joint/core').dia.Paper} paper
 * @param {import('@joint/core').dia.Graph} graph
 * @param {object} layoutGraph
 * @param {HTMLElement} mountEl
 * @param {{ onDragMove?: (elementId: string) => void, onDragEnd?: () => void }} callbacks
 */
export function wirePaperEvents(paper, graph, layoutGraph, mountEl, callbacks) {
  const nodesById = Object.fromEntries(layoutGraph.nodes.map((n) => [n.id, n]));
  /** @type {string | null} */
  let activeDragId = null;
  let dragMoved = false;

  paper.on("element:pointerdown", (view) => {
    const id = String(view.model.id);
    if (id.startsWith("__")) return;
    activeDragId = id;
    dragMoved = false;
  });

  graph.on("change:position", (element) => {
    const id = String(element.id);
    if (id.startsWith("__")) return;
    if (activeDragId === id) dragMoved = true;
    if (!activeDragId || activeDragId !== id) return;
    callbacks.onDragMove?.(id);
  });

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

  paper.on("element:pointerup", (view) => {
    const id = String(view.model.id);
    if (id.startsWith("__")) return;
    const moved = dragMoved && activeDragId === id;
    activeDragId = null;
    dragMoved = false;
    if (moved) callbacks.onDragEnd?.(id);
  });

  paper.on("link:pointerup", () => {
    callbacks.onLinkAdjust?.();
  });
}

/**
 * @param {import('@joint/core').dia.Paper} paper
 * @param {import('@joint/core').dia.Graph} graph
 * @param {string | null | undefined} nodeId
 */
export function applyHighlight(paper, graph, nodeId) {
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
