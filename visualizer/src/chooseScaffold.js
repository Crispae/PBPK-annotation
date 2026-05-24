import { getScaffoldRules } from "./pbpkgRegistry.js";
import { BODY_TEMPLATES, regionOrderForTemplate } from "./bodyTemplates.js";

/**
 * Evaluate declarative scaffold rules from PBPKG registry against model flags.
 * @param {ReturnType<import('./classifyModel.js').classifyModel>} semantic
 */
export function chooseScaffold(semantic) {
  const rules = [...getScaffoldRules()].sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  for (const rule of rules) {
    if (matchesWhen(rule.when || {}, semantic)) {
      return rule.scaffold || BODY_TEMPLATES.whole_body_classic;
    }
  }

  return BODY_TEMPLATES.whole_body_classic;
}

/**
 * @param {Record<string, unknown>} when
 * @param {Record<string, unknown>} semantic
 */
function matchesWhen(when, semantic) {
  for (const [key, expected] of Object.entries(when)) {
    if (key.endsWith("_lte")) {
      const field = key.slice(0, -4);
      if (Number(semantic[field]) > Number(expected)) return false;
      continue;
    }
    if (key.endsWith("_set")) {
      const field = key.slice(0, -4);
      const actual = semantic[field];
      if (Boolean(actual) !== Boolean(expected)) return false;
      continue;
    }
    if (semantic[key] !== expected) return false;
  }
  return true;
}

export { regionOrderForTemplate };
