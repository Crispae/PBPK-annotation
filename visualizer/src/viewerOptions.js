/** JointJS viewer toggles (persisted in localStorage). */

export const VIEWER_STORAGE_KEY = "pbpk-visualizer-viewer-options-v6";

/** @typedef {{ elkRouting: boolean, fullGraphElk: boolean, editable: boolean, autoReroute: boolean }} ViewerOptions */

export const defaultViewerOptions = {
  /** PBPK circulation templates + per-edge ELK for organ links (recommended). */
  elkRouting: true,
  /** Whole-graph ELK pass; off by default — layered ELK is spider-like on PBPK schematics. */
  fullGraphElk: false,
  editable: true,
  autoReroute: true,
};

/**
 * @returns {ViewerOptions}
 */
export function loadViewerOptions() {
  try {
    const hasV6 = Boolean(localStorage.getItem(VIEWER_STORAGE_KEY));
    const raw =
      localStorage.getItem(VIEWER_STORAGE_KEY) ||
      localStorage.getItem("pbpk-visualizer-viewer-options-v5") ||
      localStorage.getItem("pbpk-visualizer-viewer-options-v3") ||
      localStorage.getItem("pbpk-visualizer-viewer-options-v2");
    if (!raw) return { ...defaultViewerOptions };
    const parsed = JSON.parse(raw);
    // v3 "elkLayout" meant full-graph and caused spider layouts — do not enable full-graph from that flag
    const legacyElkOnly = parsed.elkLayout === true && parsed.fullGraphElk === undefined;
    // v5 often had fullGraphElk on by default; turn it off once when migrating to v6
    const migratedFromPreV6 = !hasV6;
    return {
      ...defaultViewerOptions,
      elkRouting: parsed.elkRouting ?? (legacyElkOnly ? true : parsed.elkLayout ?? true),
      fullGraphElk: migratedFromPreV6
        ? false
        : (parsed.fullGraphElk ?? defaultViewerOptions.fullGraphElk),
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
