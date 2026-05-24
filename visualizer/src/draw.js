import { nodeBox } from "./config.js";
import { colors, fonts, nodeTooltipText, paletteFor } from "./palette.js";

export { nodeTooltipText, paletteFor };

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @param {SVGElement} svg
 * @param {ReturnType<import('./createLayout.js').createLayout>} layoutGraph
 */
export function drawGraph(svg, layoutGraph) {
  clearSvg(svg);
  const { bounds } = layoutGraph;
  svg.setAttribute("viewBox", `${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`);
  svg.setAttribute("width", String(Math.ceil(bounds.width)));
  svg.setAttribute("height", String(Math.ceil(bounds.height)));

  const defs = el("defs");
  defs.appendChild(hatchPattern("venous-hatch", colors.venous.hatch, colors.venous.fill));
  defs.appendChild(hatchPattern("arterial-hatch", colors.arterial.hatch, colors.arterial.fill));
  defs.appendChild(markerDef("arrowhead", false));
  defs.appendChild(markerDef("arrowhead-rev", true));
  svg.appendChild(defs);

  const tracksLayer = drawTrackZones(layoutGraph);
  const edgePathsLayer = el("g", { id: "edge-paths" });
  const edgeLabelsLayer = el("g", { id: "edge-labels" });
  const nodesLayer = el("g", { id: "nodes" });

  if (tracksLayer) svg.appendChild(tracksLayer);

  for (const edge of layoutGraph.edges) {
    const { pathGroup, labelEl } = drawEdge(edge);
    edgePathsLayer.appendChild(pathGroup);
    if (labelEl) edgeLabelsLayer.appendChild(labelEl);
  }

  for (const node of layoutGraph.nodes) {
    nodesLayer.appendChild(drawNode(node));
  }

  svg.appendChild(edgePathsLayer);
  svg.appendChild(nodesLayer);
  svg.appendChild(edgeLabelsLayer);
}

/**
 * Light venous (blue) / arterial (red) track shading behind the schematic.
 * @param {ReturnType<import('./createLayout.js').createLayout>} layoutGraph
 */
function drawTrackZones(layoutGraph) {
  const tracks = layoutGraph.tracks;
  if (!tracks) return null;

  const group = el("g", { id: "tracks", opacity: "0.35" });
  const pad = 8;
  const centerNodes = layoutGraph.nodes.filter(
    (n) => n.role !== "venous" && n.role !== "arterial"
  );
  const minY = centerNodes.length ? Math.min(...centerNodes.map((n) => n.y)) - pad : 0;
  const maxY = centerNodes.length
    ? Math.max(...centerNodes.map((n) => n.y + n.height)) + pad
    : layoutGraph.bounds.height;

  const venous = layoutGraph.nodes.find((n) => n.role === "venous");
  const arterial = layoutGraph.nodes.find((n) => n.role === "arterial");
  const bw = venous?.width ?? 52;

  if (venous) {
    group.appendChild(
      el("rect", {
        x: String(tracks.venousX - pad),
        y: String(minY),
        width: String(bw + pad * 2),
        height: String(maxY - minY),
        fill: colors.venous.fill,
        stroke: "none",
        rx: "4",
      })
    );
  }

  if (arterial) {
    group.appendChild(
      el("rect", {
        x: String(tracks.arterialX - pad),
        y: String(minY),
        width: String(bw + pad * 2),
        height: String(maxY - minY),
        fill: colors.arterial.fill,
        stroke: "none",
        rx: "4",
      })
    );
  }

  return group.childNodes.length ? group : null;
}

/**
 * @param {SVGElement} svg
 * @param {string | null} nodeId
 */
export function setHighlight(svg, nodeId) {
  svg.querySelectorAll(".compartment-box").forEach((g) => {
    const id = g.getAttribute("data-id");
    g.classList.toggle("dimmed", Boolean(nodeId && id !== nodeId));
  });
  for (const sel of [".edge-path", ".edge-label"]) {
    svg.querySelectorAll(sel).forEach((el) => {
      const from = el.getAttribute("data-from");
      const to = el.getAttribute("data-to");
      const incident = nodeId && (from === nodeId || to === nodeId);
      el.classList.toggle("highlight", Boolean(incident));
      el.classList.toggle("dimmed", Boolean(nodeId && !incident));
    });
  }
}

/**
 * @param {object} edge
 */
function drawEdge(edge) {
  const pathGroup = el("g", { class: "edge-group" });
  const points = edge.points || [];
  if (points.length < 2) return { pathGroup, labelEl: null };

  const pathD = orthogonalPathD(points);
  const path = el("path", {
    class: "edge-path",
    d: pathD,
    "data-from": edge.from,
    "data-to": edge.to,
    "marker-end": edge.reversible ? "url(#arrowhead-rev)" : "url(#arrowhead)",
  });

  pathGroup.appendChild(path);

  const labelText = formatEdgeLabel(edge);
  let labelEl = null;
  if (labelText && edge.labelPoint) {
    labelEl = el("text", {
      class: "edge-label",
      x: String(edge.labelPoint.x),
      y: String(edge.labelPoint.y),
      "data-from": edge.from,
      "data-to": edge.to,
      "text-anchor": "start",
    });
    labelEl.textContent = labelText;
  }

  return { pathGroup, labelEl };
}

/**
 * @param {Array<{x:number,y:number}>} points
 */
function orthogonalPathD(points) {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

/**
 * @param {object} node
 */
function drawNode(node) {
  const palette = paletteFor(node);
  const group = el("g", {
    class: "compartment-box",
    "data-id": node.id,
    transform: `translate(${node.x}, ${node.y})`,
  });

  const isBloodPool = node.semanticRole === "venous" || node.semanticRole === "arterial";

  const rect = el("rect", {
    width: String(node.width),
    height: String(node.height),
    rx: isBloodPool ? "4" : String(nodeBox.rx),
    fill: palette.fill,
    stroke: palette.stroke,
    "stroke-width": "2",
  });
  if (isBloodPool) {
    rect.setAttribute("fill", `url(#${node.semanticRole}-hatch)`);
  }
  group.appendChild(rect);

  if (isBloodPool) {
    const vertical = el("text", {
      x: String(node.width / 2),
      y: String(node.height / 2),
      "text-anchor": "middle",
      fill: palette.text,
      style: `font: ${fonts.title}`,
      transform: `rotate(-90 ${node.width / 2} ${node.height / 2})`,
    });
    vertical.textContent = node.ontologyLabel || node.label || node.id;
    group.appendChild(vertical);
  } else {
    const title = el("text", {
      x: String(node.width / 2),
      y: "20",
      "text-anchor": "middle",
      fill: palette.text,
      style: `font: ${fonts.title}`,
    });
    title.textContent = node.id;
    group.appendChild(title);

    const subtitle = el("text", {
      x: String(node.width / 2),
      y: "36",
      "text-anchor": "middle",
      fill: palette.text,
      style: `font: ${fonts.subtitle}`,
    });
    subtitle.textContent = truncate(node.ontologyLabel || node.label, 28);
    group.appendChild(subtitle);

    if (node.ontologyClass) {
      const badge = el("text", {
        x: String(node.width / 2),
        y: String(node.height - 8),
        "text-anchor": "middle",
        fill: palette.text,
        style: `font: ${fonts.subtitle}`,
        opacity: "0.75",
      });
      badge.textContent = node.ontologyClass;
      group.appendChild(badge);
    }
  }

  group.addEventListener("mouseenter", () => {
    group.dispatchEvent(new CustomEvent("node-hover", { bubbles: true, detail: { node } }));
  });
  group.addEventListener("mouseleave", () => {
    group.dispatchEvent(new CustomEvent("node-leave", { bubbles: true }));
  });
  group.addEventListener("click", () => {
    group.dispatchEvent(new CustomEvent("node-select", { bubbles: true, detail: { node } }));
  });

  return group;
}

/**
 * @param {string} id
 * @param {string} strokeColor
 * @param {string} bgColor
 */
function hatchPattern(id, strokeColor, bgColor) {
  const pattern = el("pattern", {
    id,
    patternUnits: "userSpaceOnUse",
    width: "8",
    height: "8",
    patternTransform: "rotate(45)",
  });
  const bg = el("rect", { width: "8", height: "8", fill: bgColor });
  const line = el("line", {
    x1: "0",
    y1: "0",
    x2: "0",
    y2: "8",
    stroke: strokeColor,
    "stroke-width": "3",
  });
  pattern.appendChild(bg);
  pattern.appendChild(line);
  return pattern;
}

/**
 * @param {object} edge
 */
function formatEdgeLabel(edge) {
  if (!edge.reactions?.length) return "";
  const first = edge.reactions[0];
  if (edge.reactions.length === 1) return edge.reversible ? `${first} ↔` : first;
  return edge.reversible ? `${first},+${edge.reactions.length - 1} ↔` : `${first},+${edge.reactions.length - 1}`;
}

/**
 * @param {boolean} reversible
 */
function markerDef(id, reversible) {
  const marker = el("marker", {
    id,
    markerWidth: "8",
    markerHeight: "8",
    refX: "7",
    refY: "4",
    orient: "auto",
    markerUnits: "strokeWidth",
  });
  const path = el("path", {
    d: reversible ? "M0,0 L0,8 L8,4 z M8,0 L8,8" : "M0,0 L8,4 L0,8 z",
    fill: colors.edge,
  });
  marker.appendChild(path);
  return marker;
}

/**
 * @param {SVGElement} svg
 */
function clearSvg(svg) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

/**
 * @param {string} name
 * @param {Record<string, string>} attrs
 */
function el(name, attrs = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  return node;
}

/**
 * @param {string} text
 * @param {number} max
 */
function truncate(text, max) {
  if (!text || text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

