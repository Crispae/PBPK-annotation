/** Estimate compartment label geometry for dynamic node sizing. */

import { nodeBox } from "../config/layoutDefaults.js";
import { isBloodColumn } from "../semantic/roles.js";

const TYPO = {
  fontSize: 11,
  lineHeight: 15,
  paddingX: 16,
  paddingY: 12,
  /** Approximate width of one character at fontSize 11 / weight 600. */
  charWidth: 6.6,
};

/**
 * @param {object} node
 * @returns {string[]}
 */
export function compartmentLabelLines(node) {
  const title = String(node.id || "").trim();
  const subtitle = String(node.ontologyLabel || node.label || "").trim();
  /** @type {string[]} */
  const lines = [];
  if (title) lines.push(title);
  if (subtitle && subtitle !== title) lines.push(subtitle);
  if (node.ontologyClass) lines.push(String(node.ontologyClass).trim());
  return lines.length ? lines : [title || "compartment"];
}

/**
 * Word-wrap a single line to fit within maxWidth (px).
 * @param {string} text
 * @param {number} maxWidth
 */
export function wrapLine(text, maxWidth) {
  const maxChars = Math.max(6, Math.floor(maxWidth / TYPO.charWidth));
  if (text.length <= maxChars) return [text];

  /** @type {string[]} */
  const out = [];
  const words = text.split(/\s+/).filter(Boolean);
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) out.push(current);
    if (word.length > maxChars) {
      for (let i = 0; i < word.length; i += maxChars) {
        out.push(word.slice(i, i + maxChars));
      }
      current = "";
    } else {
      current = word;
    }
  }
  if (current) out.push(current);
  return out.length ? out : [text.slice(0, maxChars)];
}

/**
 * @param {string[]} lines
 * @param {number} innerWidth
 */
function wrapLines(lines, innerWidth) {
  return lines.flatMap((line) => wrapLine(line, innerWidth));
}

/**
 * @param {string[]} lines
 */
function longestLineWidth(lines) {
  return Math.max(...lines.map((line) => line.length * TYPO.charWidth), 0);
}

/**
 * @param {object} node
 * @param {typeof nodeBox} [boxCfg]
 */
export function measureNodeBox(node, boxCfg = nodeBox) {
  const {
    minWidth = 120,
    minHeight = 56,
    maxWidth = 240,
    maxHeight = 120,
  } = boxCfg;

  const sourceLines = compartmentLabelLines(node);
  const innerMax = maxWidth - TYPO.paddingX;
  let wrapped = wrapLines(sourceLines, innerMax);

  let width = Math.ceil(
    Math.max(minWidth, Math.min(maxWidth, longestLineWidth(wrapped) + TYPO.paddingX))
  );
  const innerWidth = width - TYPO.paddingX;
  wrapped = wrapLines(sourceLines, innerWidth);

  const maxLines = Math.max(1, Math.floor((maxHeight - TYPO.paddingY) / TYPO.lineHeight));
  let truncated = false;
  if (wrapped.length > maxLines) {
    truncated = true;
    wrapped = wrapped.slice(0, maxLines);
    const last = wrapped[maxLines - 1];
    wrapped[maxLines - 1] = last.length > 3 ? `${last.slice(0, Math.max(3, last.length - 1))}…` : `${last}…`;
  }

  const naturalHeight = wrapped.length * TYPO.lineHeight + TYPO.paddingY;
  const height = Math.ceil(Math.max(minHeight, Math.min(maxHeight, naturalHeight)));

  return {
    width,
    height,
    labelLines: wrapped,
    truncated,
    typography: TYPO,
  };
}

/**
 * Apply dynamic width/height from label content (blood pools keep fixed width).
 * @param {Array<object>} nodes
 * @param {object} cfg
 */
export function applyDynamicNodeSizes(nodes, cfg = {}) {
  const boxCfg = { ...nodeBox, ...(cfg.nodeBox || {}) };
  const scale = cfg.compact ? 0.9 : 1;

  for (const node of nodes) {
    if (isBloodColumn(node)) {
      node.width = cfg.bloodColumnWidth ?? boxCfg.bloodColumnWidth ?? 52;
      node.height = Math.round(boxCfg.minHeight * scale);
      node.labelLines = [node.ontologyLabel || node.label || node.id];
      continue;
    }

    const measured = measureNodeBox(node, {
      ...boxCfg,
      minWidth: Math.round((boxCfg.minWidth ?? 120) * scale),
      minHeight: Math.round((boxCfg.minHeight ?? 56) * scale),
      maxWidth: Math.round((boxCfg.maxWidth ?? 240) * scale),
      maxHeight: Math.round((boxCfg.maxHeight ?? 120) * scale),
    });

    node.width = measured.width;
    node.height = measured.height;
    node.labelLines = measured.labelLines;
    node.labelTruncated = measured.truncated;
  }
}

export { TYPO as labelTypography };
