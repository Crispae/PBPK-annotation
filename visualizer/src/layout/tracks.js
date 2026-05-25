/**
 * Grid-based circulatory tracks (venous | center | arterial [+ lymph]).
 *
 * The geometry (canvas width, column widths, gaps, track fractions) is read
 * from the PBPKG registry first via `scaffoldLayout(scaffoldKey)`, then
 * overlaid with the per-call `cfg` (which already contains the layout
 * fallbacks from `layoutDefaults.js`).  This keeps the layout engine
 * ontology-driven while preserving safe fallbacks.
 */

import { scaffoldLayout } from "../registry/pbpkgRegistry.js";

/**
 * @param {object} cfg
 * @param {{
 *   hasVenous?: boolean,
 *   hasArterial?: boolean,
 *   hasLymph?: boolean,
 *   scaffold?: string,
 * }} options
 */
export function computeLayoutTracks(cfg, options = {}) {
  const scaffoldKey = options.scaffold ?? cfg.scaffold;
  const registryLayout = scaffoldKey ? scaffoldLayout(scaffoldKey) : {};

  const merged = { ...registryLayout, ...cfg };
  const W = merged.totalWidth;
  const frac =
    merged.trackFractions ||
    registryLayout.trackFractions ||
    { venous: 0.15, center: 0.5, arterial: 0.85, lymph: 0.28 };
  const bw = merged.bloodColumnWidth;
  const cw = merged.centerColumnWidth;
  const gap = merged.columnGap;

  let venousX = Math.round(W * frac.venous - bw / 2);
  let arterialX = Math.round(W * frac.arterial - bw / 2);
  let centerLeft = Math.round(W * frac.center - cw / 2);

  venousX = Math.max(merged.margin, venousX);
  if (options.hasVenous === false) venousX = merged.margin;

  if (options.hasArterial === false) {
    arterialX = centerLeft + cw + gap;
  } else {
    arterialX = Math.max(centerLeft + cw + gap, arterialX);
  }

  centerLeft = options.hasVenous !== false ? venousX + bw + gap : merged.margin;

  if (options.hasArterial !== false) {
    const minCenter = venousX + bw + gap;
    const maxCenter = arterialX - gap - cw;
    centerLeft = Math.max(minCenter, Math.min(centerLeft, maxCenter));
  }

  const lymphX =
    options.hasLymph && frac.lymph != null
      ? Math.round(W * frac.lymph - bw / 2)
      : null;

  return {
    venousX,
    arterialX,
    centerLeft,
    lymphX,
    centerCenter: centerLeft + cw / 2,
    canvasWidth: W,
    scaffold: scaffoldKey ?? null,
  };
}
