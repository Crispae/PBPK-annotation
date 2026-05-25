import { Parser, Store } from "n3";

/**
 * Parse Turtle text into an N3 Store.
 * @param {string} text
 * @returns {import('n3').Store}
 */
export function parseTtl(text) {
  const store = new Store();
  const parser = new Parser();
  store.addQuads(parser.parse(text));
  return store;
}

/**
 * @param {import('n3').Store} store
 * @param {string} subject
 * @param {string} predicate
 */
export function objectsOf(store, subject, predicate) {
  return store.getObjects(subject, predicate).map((term) => term.value ?? String(term));
}

/**
 * @param {import('n3').Store} store
 * @param {string} subject
 * @param {string} predicate
 */
export function objectOf(store, subject, predicate) {
  const values = objectsOf(store, subject, predicate);
  return values.length ? values[0] : null;
}

/**
 * @param {import('n3').Store} store
 * @param {string} subject
 * @param {string} predicate
 */
export function literalsOf(store, subject, predicate) {
  return store
    .getQuads(subject, predicate, null, null)
    .map((q) => q.object.value ?? String(q.object))
    .filter(Boolean);
}

/**
 * @param {import('n3').Store} store
 * @param {string} subject
 * @param {string} predicate
 */
export function literalOf(store, subject, predicate) {
  const values = literalsOf(store, subject, predicate);
  return values.length ? values[0] : null;
}

/**
 * Extract local id from PBPK model IRI (.../compartment/Art).
 * @param {string} iri
 */
export function localIdFromIri(iri) {
  if (!iri) return "";
  const parts = iri.split("/");
  return parts[parts.length - 1] || iri;
}

/**
 * Shorten OBO/PBPKO IRI to PBPKO_00xxx.
 * @param {string} iri
 */
export function shortOntologyId(iri) {
  if (!iri) return "";
  const marker = "obo/PBPKO_";
  const idx = iri.indexOf(marker);
  if (idx >= 0) return `PBPKO_${iri.slice(idx + marker.length)}`;
  if (iri.includes("PBPKO_")) {
    const match = iri.match(/PBPKO_\d+/);
    return match ? match[0] : iri;
  }
  return iri;
}
