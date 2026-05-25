import { shapes } from "@joint/core";
import { colors, paletteFor } from "../config/palette.js";
import { labelTypography } from "../layout/measureLabel.js";

export function edgeKey(edge) {
  return `flow:${edge.from}->${edge.to}`;
}

/** JointJS convention: tip at (0,0), body to +x; targetMarker gets auto 180° + path tangent. */
const FLOW_ARROW_MARKER_D = "M 8 -4 0 0 8 4 z";

export function createCompartmentElement(node) {
  const palette = paletteFor(node);
  const isBlood = node.semanticRole === "venous" || node.semanticRole === "arterial";
  const title = node.id;
  const labelText = Array.isArray(node.labelLines) ? node.labelLines.join("\n") : title;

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

  const innerW = Math.max(40, node.width - labelTypography.paddingX);
  const innerH = Math.max(24, node.height - labelTypography.paddingY);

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
        text: labelText,
        fill: palette.text,
        fontSize: labelTypography.fontSize,
        fontFamily: "system-ui, sans-serif",
        fontWeight: 600,
        lineHeight: `${labelTypography.lineHeight}px`,
        textWrap: {
          width: innerW,
          height: innerH,
          ellipsis: Boolean(node.labelTruncated),
        },
        x: "calc(w/2)",
        y: "calc(h/2)",
        textAnchor: "middle",
        textVerticalAnchor: "middle",
      },
    },
  });
}

export function createFlowLink(edge) {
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
          d: FLOW_ARROW_MARKER_D,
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
      d: FLOW_ARROW_MARKER_D,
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

export function drawTrackBands(graph, layoutGraph, tracks) {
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

function formatEdgeLabel(edge) {
  if (!edge.reactions?.length) return "";
  const first = edge.reactions[0];
  if (edge.reactions.length === 1) return edge.reversible ? `${first} ↔` : first;
  return edge.reversible ? `${first},+${edge.reactions.length - 1} ↔` : `${first},+${edge.reactions.length - 1}`;
}
