import { getRouteRules } from "../registry/pbpkgRegistry.js";
import { isOrgan } from "../semantic/roles.js";

/** @typedef {{x:number,y:number,width:number,height:number,role?:string,semanticRole?:string,id?:string,cy?:number,anchors?:object,subcompartmentType?:string,parentOrgan?:string,ontologyClass?:string,semanticType?:string,label?:string}} LayoutNode */

/**
 * @param {LayoutNode} node
 */
function role(node) {
  return node.role || node.semanticRole;
}

/**
 * PBPK flow semantics for orthogonal edge templates (ontology rule evaluator).
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 */
export function resolveRoute(from, to) {
  const rules = [...getRouteRules()].sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  for (const rule of rules) {
    if (matchesRouteRule(rule, from, to)) {
      return rule.route || "other";
    }
  }

  return "other";
}

/**
 * @param {Record<string, unknown>} rule
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 */
function matchesRouteRule(rule, from, to) {
  const checks = [
    ["fromRole", role(from)],
    ["toRole", role(to)],
    ["fromSubcompartmentType", from.subcompartmentType],
    ["toSubcompartmentType", to.subcompartmentType],
    ["fromParentOrgan", from.parentOrgan],
    ["toParentOrgan", to.parentOrgan],
    ["fromSemanticType", from.semanticType],
    ["toSemanticType", to.semanticType],
  ];

  for (const [key, actual] of checks) {
    const expected = rule[key];
    if (expected == null) continue;
    if (expected === "*") continue;
    if (actual !== expected) return false;
  }

  if (rule.fromIsOrgan != null && isOrgan(from) !== Boolean(rule.fromIsOrgan)) return false;
  if (rule.toIsOrgan != null && isOrgan(to) !== Boolean(rule.toIsOrgan)) return false;

  if (rule.fromGlyph != null && from.subcompartmentType !== rule.fromGlyph) return false;
  if (rule.toGlyph != null && to.subcompartmentType !== rule.toGlyph) return false;

  return true;
}

/** @deprecated Use resolveRoute */
export const classifyRoute = resolveRoute;

/**
 * @param {string} routeType
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 * @param {{from:string,to:string}} edge
 */
export function laneGroupKey(routeType, from, to, edge) {
  switch (routeType) {
    case "arterial_to_organ":
      return `art-out:${from.id}`;
    case "organ_to_venous":
      return `ven-in:${to.id}`;
    case "organ_to_arterial":
    case "lung_to_arterial":
      return `art-in:${to.id}`;
    case "venous_to_lung":
    case "venous_out":
      return `ven-out:${from.id}`;
    case "portal_to_liver":
    case "gi_absorption":
      return `portal:${from.id}->${to.id}`;
    case "bile_loop":
      return `bile:${edge.from}->${edge.to}`;
    case "lymph_return":
      return `lymph:${edge.from}->${edge.to}`;
    case "organ_to_organ":
    case "other":
      return `organ-out:${from.id}`;
    default:
      return `link-out:${from.id}`;
  }
}
