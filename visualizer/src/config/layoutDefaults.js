/** Visual layout geometry and edge-routing defaults. */

export const semanticLayout = {
  margin: 40,
  titleBand: 8,
  bloodColumnWidth: 52,
  centerColumnWidth: 320,
  columnGap: 72,
  rowGap: 44,
  intraGap: 24,
  totalWidth: 640,
  trackFractions: {
    venous: 0.15,
    lymph: 0.28,
    center: 0.5,
    arterial: 0.85,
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
  width: 150,
  height: 64,
  rx: 8,
  headerHeight: 22,
};

/**
 * @param {typeof semanticLayout} cfg
 */
export function getLayoutMetrics(cfg) {
  const scale = cfg.compact ? 0.85 : 1;
  return {
    organW: Math.round(nodeBox.width * scale),
    organH: Math.round(nodeBox.height * scale),
    centerW: cfg.centerColumnWidth,
    innerGap: cfg.intraGap,
  };
}
