import { isOrgan } from "./semanticRole.js";

/** @typedef {{x:number,y:number,width:number,height:number,role?:string,semanticRole?:string,id?:string,cy?:number,anchors?:object}} LayoutNode */

/**
 * @param {LayoutNode} node
 */
function role(node) {
  return node.role || node.semanticRole;
}

/**
 * PBPK flow semantics for orthogonal edge templates.
 * @param {LayoutNode} from
 * @param {LayoutNode} to
 */
function isLymph(node) {
  return node.semanticType === "lymph" || norm(`${node.label} ${node.id}`).includes("lymph");
}

function isBile(node) {
  return node.semanticType === "bile" || norm(`${node.label} ${node.id}`).includes("bile");
}

function isGiLumen(node) {
  return node.subcompartmentType === "lumen" || node.subcompartmentType === "enterocyte";
}

function norm(text) {
  return (text || "").toLowerCase();
}

export function classifyRoute(from, to) {
  const fr = role(from);
  const tr = role(to);

  if (isBile(from) || isBile(to)) return "bile_loop";
  if (isLymph(from) || isLymph(to)) return "lymph_return";
  if (isGiLumen(from) && (tr === "liver" || to.parentOrgan === "liver")) return "gi_absorption";
  if (fr === "arterial" && isOrgan(to)) return "arterial_to_organ";
  if (isOrgan(from) && tr === "venous") return "organ_to_venous";
  if (isOrgan(from) && tr === "arterial") return "organ_to_arterial";
  if (fr === "venous" && tr === "lung") return "venous_to_lung";
  if (fr === "lung" && tr === "arterial") return "lung_to_arterial";
  if (fr === "portal_in" && tr === "liver") return "portal_to_liver";
  if (isOrgan(from) && isOrgan(to)) return "organ_to_organ";
  if (fr === "venous") return "venous_out";
  if (tr === "arterial") return "to_arterial";
  return "other";
}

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
      return `organ:${edge.from}->${edge.to}`;
    default:
      return `${edge.from}->${edge.to}`;
  }
}
