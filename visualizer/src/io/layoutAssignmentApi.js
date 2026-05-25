/** @typedef {import('./schemas').LayoutAssignmentResponse} LayoutAssignmentResponse */

function defaultLayoutApiBaseUrl() {
  const fromEnv = import.meta.env?.VITE_LAYOUT_API_URL;
  if (fromEnv) return fromEnv;
  if (typeof globalThis !== "undefined" && globalThis.document) return "/api/layout";
  return "http://127.0.0.1:8000";
}

const DEFAULT_BASE_URL = defaultLayoutApiBaseUrl();

/**
 * Fetch SHACL-based layout assignment from the FastAPI backend.
 * @param {string} ttlText
 * @param {{ baseUrl?: string, signal?: AbortSignal }} [options]
 * @returns {Promise<LayoutAssignmentResponse | null>}
 */
export async function fetchLayoutAssignment(ttlText, options = {}) {
  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
  const form = new FormData();
  form.append("ttl_text", ttlText);

  const response = await fetch(`${baseUrl}/layout-assignment`, {
    method: "POST",
    body: form,
    signal: options.signal,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Layout assignment failed (${response.status}): ${detail}`);
  }

  return /** @type {LayoutAssignmentResponse} */ (await response.json());
}

/**
 * Convert backend assignment payload into layout engine override config.
 * @param {LayoutAssignmentResponse["assignment"]} assignment
 */
export function toLayoutAssignmentOverride(assignment) {
  if (!assignment?.profileId || !assignment?.scaffold) {
    throw new Error("Backend layout assignment response is missing profileId or scaffold.");
  }
  return {
    profileId: assignment.profileId,
    scaffold: assignment.scaffold,
    description: assignment.description || "",
    layout: assignment.layout || {},
    routing: assignment.routing || {},
    matchedBy: assignment.matchedBy || [],
    source: assignment.source || "shacl",
    confidence: 0.9,
  };
}

export { DEFAULT_BASE_URL as LAYOUT_API_BASE_URL };
