import { createLayout } from "./createLayout.js";
import { downloadPng, downloadSvg } from "./export.js";
import { extractGraph } from "./extractGraph.js";
import {
  applyViewerOptions,
  disposeJointGraph,
  getActivePaper,
  renderJointGraph,
  rerouteActiveGraph,
  setHighlight,
} from "./jointGraph.js";
import { nodeTooltipText } from "./palette.js";
import { parseTtl } from "./parseTtl.js";
import { loadViewerOptions, saveViewerOptions } from "./viewerOptions.js";

const ttlInput = document.getElementById("ttl-input");
const exportSvgBtn = document.getElementById("export-svg");
const exportPngBtn = document.getElementById("export-png");
const paperMount = document.getElementById("paper-mount");
const placeholder = document.getElementById("placeholder");
const modelTitle = document.getElementById("model-title");
const modelStats = document.getElementById("model-stats");
const layoutWarning = document.getElementById("layout-warning");
const tooltip = document.getElementById("tooltip");

const optElkRouting = document.getElementById("opt-elk-routing");
const optFullGraphElk = document.getElementById("opt-full-graph-elk");
const optEditable = document.getElementById("opt-editable");
const optAutoReroute = document.getElementById("opt-auto-reroute");
const rerouteBtn = document.getElementById("reroute-btn");
const zoomInBtn = document.getElementById("zoom-in");
const zoomOutBtn = document.getElementById("zoom-out");
const zoomFitBtn = document.getElementById("zoom-fit");

/** @type {Awaited<ReturnType<createLayout>> | null} */
let currentLayout = null;
/** @type {string | null} */
let selectedNodeId = null;
/** @type {{ model: object, nodes: Array<object>, edges: Array<object>, sourceName: string } | null} */
let lastGraph = null;

/** @type {import('./viewerOptions.js').ViewerOptions} */
let viewerOptions = loadViewerOptions();

syncViewerControlsToDom();

ttlInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  await loadTtlText(await file.text(), file.name);
});

exportSvgBtn.addEventListener("click", () => {
  const paper = getActivePaper();
  if (paper) downloadSvg(paper, `${safeName(currentLayout)}.svg`);
});

exportPngBtn.addEventListener("click", async () => {
  const paper = getActivePaper();
  if (paper) await downloadPng(paper, `${safeName(currentLayout)}.png`);
});

optElkRouting?.addEventListener("change", async () => {
  viewerOptions.elkRouting = optElkRouting.checked;
  saveViewerOptions(viewerOptions);
  updateViewerControlState();
  if (lastGraph) await reloadView();
});

optFullGraphElk?.addEventListener("change", async () => {
  viewerOptions.fullGraphElk = optFullGraphElk.checked;
  saveViewerOptions(viewerOptions);
  updateViewerControlState();
  if (lastGraph) await reloadView();
});

optEditable?.addEventListener("change", async () => {
  viewerOptions.editable = optEditable.checked;
  saveViewerOptions(viewerOptions);
  updateViewerControlState();
  await applyViewerOptions({ editable: viewerOptions.editable });
});

optAutoReroute?.addEventListener("change", () => {
  viewerOptions.autoReroute = optAutoReroute.checked;
  saveViewerOptions(viewerOptions);
  updateViewerControlState();
});

rerouteBtn?.addEventListener("click", async () => {
  rerouteBtn.disabled = true;
  try {
    await rerouteActiveGraph();
  } finally {
    rerouteBtn.disabled = false;
  }
});

paperMount.addEventListener("node-hover", (event) => {
  const { node } = event.detail;
  tooltip.classList.remove("hidden");
  tooltip.textContent = nodeTooltipText(node);
});

paperMount.addEventListener("node-leave", () => {
  if (!selectedNodeId) tooltip.classList.add("hidden");
});

paperMount.addEventListener("node-select", (event) => {
  const { node } = event.detail;
  selectedNodeId = selectedNodeId === node.id ? null : node.id;
  setHighlight(selectedNodeId);
  if (selectedNodeId) {
    tooltip.classList.remove("hidden");
    tooltip.textContent = nodeTooltipText(node);
  } else {
    tooltip.classList.add("hidden");
  }
});

/** @type {{ zoomIn: () => void, zoomOut: () => void, zoomFit: () => void } | null} */
let paperZoom = null;

paperMount.addEventListener("paper-controls-ready", (event) => {
  paperZoom = event.detail;
});

zoomInBtn?.addEventListener("click", () => paperZoom?.zoomIn());
zoomOutBtn?.addEventListener("click", () => paperZoom?.zoomOut());
zoomFitBtn?.addEventListener("click", () => paperZoom?.zoomFit());

/**
 * @param {string} text
 * @param {string} sourceName
 */
async function loadTtlText(text, sourceName) {
  try {
    const store = parseTtl(text);
    const graph = extractGraph(store);
    if (!graph.nodes.length) {
      showError("No sbml:Compartment nodes found in this TTL file.");
      return;
    }
    await render(graph.model, graph.nodes, graph.edges, sourceName);
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
  }
}

/**
 * @param {object} model
 * @param {Array<object>} nodes
 * @param {Array<object>} edges
 * @param {string} [sourceName]
 */
async function render(model, nodes, edges, sourceName = "") {
  lastGraph = { model, nodes, edges, sourceName };
  disposeJointGraph();
  currentLayout = await createLayout(
    { model, nodes, edges },
    { orthogonalOnly: !viewerOptions.elkRouting }
  );
  await renderJointGraph(paperMount, currentLayout, viewerOptions);
  selectedNodeId = null;
  setHighlight(null);

  placeholder.classList.add("hidden");
  paperMount.classList.remove("hidden");

  modelTitle.textContent = `${model.label || model.id}${sourceName ? ` (${sourceName})` : ""}`;
  updateModelStats(nodes.length, edges.length);
  if (currentLayout.layoutMode === "degraded") {
    layoutWarning.textContent = currentLayout.layoutDescription;
    layoutWarning.classList.remove("hidden");
  } else {
    layoutWarning.classList.add("hidden");
  }
  tooltip.classList.add("hidden");
  updateViewerControlState();
}

async function reloadView() {
  if (!lastGraph) return;
  const { model, nodes, edges, sourceName } = lastGraph;
  await render(model, nodes, edges, sourceName);
}

function syncViewerControlsToDom() {
  if (optElkRouting) optElkRouting.checked = viewerOptions.elkRouting;
  if (optFullGraphElk) optFullGraphElk.checked = viewerOptions.fullGraphElk;
  if (optEditable) optEditable.checked = viewerOptions.editable;
  if (optAutoReroute) optAutoReroute.checked = viewerOptions.autoReroute;
}

function updateViewerControlState() {
  if (optAutoReroute) {
    optAutoReroute.disabled = !viewerOptions.editable;
  }
  if (rerouteBtn) {
    rerouteBtn.disabled = !currentLayout;
  }
}

/**
 * @param {number} nodeCount
 * @param {number} edgeCount
 */
function updateModelStats(nodeCount, edgeCount) {
  if (!currentLayout) return;
  let routingLabel = "PBPK orthogonal templates";
  if (viewerOptions.elkRouting) routingLabel = "PBPK templates + ELK (organ links)";
  if (viewerOptions.fullGraphElk) routingLabel = "Full-graph ELK (experimental)";

  modelStats.classList.remove("hidden");
  modelStats.innerHTML = `
    <dt>Compartments</dt><dd>${nodeCount}</dd>
    <dt>Flows (edges)</dt><dd>${edgeCount}</dd>
    <dt>Layout</dt><dd>${currentLayout.layoutMode === "schematic" ? "Schematic (semantic)" : "Degraded list"}</dd>
    <dt>Routing</dt><dd>${routingLabel}</dd>
    <dt>Edit</dt><dd>${viewerOptions.editable ? "Drag compartments; pan on canvas" : "Off"}</dd>
    <dt>Renderer</dt><dd>JointJS</dd>
    <dt>Template</dt><dd>${currentLayout.template || "—"}</dd>
    <dt>Detail</dt><dd>${currentLayout.displayMode || "—"}</dd>
  `;
}

/**
 * @param {string} message
 */
function showError(message) {
  disposeJointGraph();
  lastGraph = null;
  currentLayout = null;
  placeholder.classList.remove("hidden");
  placeholder.textContent = `Error: ${message}`;
  paperMount.classList.add("hidden");
  modelTitle.textContent = "Failed to load model";
  modelStats.classList.add("hidden");
  layoutWarning.classList.add("hidden");
  updateViewerControlState();
}

/**
 * @param {Awaited<ReturnType<createLayout>> | null} layout
 */
function safeName(layout) {
  const id = layout?.model?.id || "pbpk-model";
  return id.replace(/[^\w.-]+/g, "_");
}
