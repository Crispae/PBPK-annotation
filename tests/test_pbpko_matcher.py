"""Unit tests for tiered PBPKO matcher."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from pbpko_matcher import (  # noqa: E402
    Candidate,
    IndexTerm,
    Synonym,
    classify_match,
    match_one,
    match_t2,
    match_t3,
    normalize_id,
    pick_best,
)
from pbpko_index import normalize_label  # noqa: E402

INDEX_PATH = ROOT / "data" / "pbpko_term_index.csv"
SYNONYMS_PATH = ROOT / "data" / "pbpko_synonyms.csv"


@unittest.skipUnless(INDEX_PATH.exists(), "term index not built")
class MatcherTests(unittest.TestCase):
  @classmethod
  def setUpClass(cls) -> None:
      from pbpko_matcher import load_index, load_synonyms, index_by_category, synonyms_by_type

      cls.terms = load_index(INDEX_PATH)
      cls.grouped = index_by_category(cls.terms)
      cls.synonyms = synonyms_by_type(load_synonyms(SYNONYMS_PATH))
      cls.terms_by_iri = {t.ontology_iri: t for t in cls.terms}

  def _candidate(self, element_id: str, element_type: str = "compartment", label: str | None = None) -> Candidate:
      label = label or element_id
      norm_id = normalize_id(element_id)
      norm_label = normalize_label(label)
      tokens = frozenset(norm_id.split()) | frozenset(norm_label.split())
      return Candidate("test", element_type, element_id, label, norm_id, norm_label, tokens)

  def test_liver_maps_high_confidence(self) -> None:
      candidate = self._candidate("Liver", label="liver")
      match = match_one(candidate, self.grouped["compartment"], self.synonyms["compartment"], self.terms_by_iri)
      self.assertIsNotNone(match)
      self.assertIn("PBPKO_00558", match.ontology_iri)
      self.assertGreaterEqual(match.confidence, 0.85)
      self.assertEqual(classify_match(match, 0.85, 0.60), "auto")

  def test_blood_via_synonym(self) -> None:
      candidate = self._candidate("Blood")
      match = match_one(candidate, self.grouped["compartment"], self.synonyms["compartment"], self.terms_by_iri)
      self.assertIsNotNone(match)
      self.assertIn("PBPKO_00464", match.ontology_iri)

  def test_ambiguous_short_id_not_auto_wrong_class(self) -> None:
      candidate = self._candidate("A", label="A")
      match = match_one(candidate, self.grouped["compartment"], self.synonyms["compartment"], self.terms_by_iri)
      if match is not None:
          self.assertLess(match.confidence, 0.85)

  def test_pick_best_breaks_ties(self) -> None:
      from pbpko_matcher import MatchCandidate

      matches = [
          MatchCandidate("iri1", "longer label name", "m", "T5", 0.70, "a"),
          MatchCandidate("iri2", "short", "m", "T5", 0.70, "b"),
      ]
      best = pick_best(matches)
      self.assertIsNone(best)

  def test_volume_fraction_parameter(self) -> None:
      candidate = self._candidate("scVFat", element_type="parameter", label="scVFat")
      match = match_one(candidate, self.grouped["parameter"], self.synonyms["parameter"], self.terms_by_iri)
      self.assertIsNotNone(match)
      self.assertIn("PBPKO_00086", match.ontology_iri)
      self.assertEqual(candidate.element_type, "parameter")


if __name__ == "__main__":
    unittest.main()
