/** JointJS viewer toggles (persisted in localStorage). */

export const VIEWER_STORAGE_KEY = "pbpk-visualizer-viewer-options-v5";

/** @typedef {{ elkRouting: boolean, fullGraphElk: boolean, editable: boolean, autoReroute: boolean }} ViewerOptions */

export const defaultViewerOptions = {
  /** Keep PBPK node placement, but let ELK route edges against those fixed positions. */
  elkRouting: true,
  fullGraphElk: true,
  editable: true,
  autoReroute: true,
};

/**
 * @returns {ViewerOptions}
 */
export function loadViewerOptions() {
  try {
    const raw =
      localStorage.getItem(VIEWER_STORAGE_KEY) ||
      localStorage.getItem("pbpk-visualizer-viewer-options-v3") ||
      localStorage.getItem("pbpk-visualizer-viewer-options-v2");
    if (!raw) return { ...defaultViewerOptions };
    const parsed = JSON.parse(raw);
    // v3 "elkLayout" meant full-graph and caused spider layouts — do not enable full-graph from that flag
    const legacyElkOnly = parsed.elkLayout === true && parsed.fullGraphElk === undefined;
    return {
      ...defaultViewerOptions,
      elkRouting: parsed.elkRouting ?? (legacyElkOnly ? true : parsed.elkLayout ?? true),
      fullGraphElk: parsed.fullGraphElk ?? defaultViewerOptions.fullGraphElk,
      editable: parsed.editable ?? defaultViewerOptions.editable,
      autoReroute: parsed.autoReroute ?? defaultViewerOptions.autoReroute,
    };
  } catch {
    return { ...defaultViewerOptions };
  }
}

/**
 * @param {ViewerOptions} options
 */
export function saveViewerOptions(options) {
  localStorage.setItem(VIEWER_STORAGE_KEY, JSON.stringify(options));
}
