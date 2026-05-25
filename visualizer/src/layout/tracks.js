/**
 * Grid-based circulatory tracks (venous | center | arterial [+ lymph]).
 * Column centers use canvas fractions from standard PBPK schematics.
 */

/**
 * @param {object} cfg
 * @param {{ hasVenous?: boolean, hasArterial?: boolean, hasLymph?: boolean }} options
 */
export function computeLayoutTracks(cfg, options = {}) {
  const W = cfg.totalWidth;
  const frac = cfg.trackFractions || { venous: 0.15, center: 0.5, arterial: 0.85, lymph: 0.28 };
  const bw = cfg.bloodColumnWidth;
  const cw = cfg.centerColumnWidth;
  const gap = cfg.columnGap;

  let venousX = Math.round(W * frac.venous - bw / 2);
  let arterialX = Math.round(W * frac.arterial - bw / 2);
  let centerLeft = Math.round(W * frac.center - cw / 2);

  venousX = Math.max(cfg.margin, venousX);
  if (options.hasVenous === false) venousX = cfg.margin;

  if (options.hasArterial === false) {
    arterialX = centerLeft + cw + gap;
  } else {
    arterialX = Math.max(centerLeft + cw + gap, arterialX);
  }

  centerLeft = options.hasVenous !== false ? venousX + bw + gap : cfg.margin;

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
  };
}
