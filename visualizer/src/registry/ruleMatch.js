/**
 * Shared predicate matcher for declarative PBPKG profile/scaffold rules.
 * @param {Record<string, unknown>} when
 * @param {Record<string, unknown>} features
 */
export function matchesWhen(when, features) {
  for (const [key, expected] of Object.entries(when)) {
    if (key.endsWith("_lte")) {
      const field = key.slice(0, -4);
      if (Number(features[field]) > Number(expected)) return false;
      continue;
    }
    if (key.endsWith("_gte")) {
      const field = key.slice(0, -4);
      if (Number(features[field]) < Number(expected)) return false;
      continue;
    }
    if (key.endsWith("_set")) {
      const field = key.slice(0, -4);
      if (Boolean(features[field]) !== Boolean(expected)) return false;
      continue;
    }
    if (features[key] !== expected) return false;
  }
  return true;
}

/**
 * @param {Array<{ priority?: number }>} rules
 */
export function sortRulesByPriority(rules) {
  return [...rules].sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
}
