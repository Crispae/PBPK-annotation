/** Visual layout geometry and edge-routing defaults. */

export const semanticLayout = {
  margin: 40,
  titleBand: 8,
  bloodColumnWidth: 52,
  centerColumnWidth: 620,
  columnGap: 72,
  rowGap: 44,
  intraGap: 24,
  totalWidth: 1080,
  trackFractions: {
    venous: 0.1,
    lymph: 0.22,
    center: 0.5,
    arterial: 0.9,
  },
  portalSpread: 0.2,
  compact: false,
  scaleByVolume: false,
};

export const edgeRouting = {
  laneSpacing: 12,
  channelPad: 20,
  gutter: 12,
  channelLaneStep: 10,
  maxPerChannel: 4,
};

export const nodeBox = {
  /** Default / fallback when label measurement is unavailable. */
  width: 160,
  height: 64,
  minWidth: 120,
  minHeight: 56,
  maxWidth: 240,
  maxHeight: 120,
  rx: 8,
  headerHeight: 22,
};

/**
 * @param {typeof semanticLayout} cfg
 */
export function getLayoutMetrics(cfg) {
  const scale = cfg.compact ? 0.85 : 1;
  return {
    organW: Math.round(nodeBox.minWidth * scale),
    organH: Math.round(nodeBox.minHeight * scale),
    centerW: cfg.centerColumnWidth,
    innerGap: cfg.intraGap,
  };
}
