from __future__ import annotations

from pathlib import Path

import pytest

from backend.app.service import layout_assignment_for_ttl, validate_ttl

REPO_ROOT = Path(__file__).resolve().parents[2]
LOCCISANO_TTL = REPO_ROOT / "output" / "oral" / "ttl" / "Loccisano.ttl"
ELMASRI_TTL = REPO_ROOT / "output" / "oral" / "ttl" / "ElMasri2008.ttl"


@pytest.fixture(scope="module")
def loccisano_text() -> str:
    return LOCCISANO_TTL.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def elmasri_text() -> str:
    return ELMASRI_TTL.read_text(encoding="utf-8")


def test_loccisano_minimal_profile(loccisano_text: str) -> None:
    result = layout_assignment_for_ttl(loccisano_text)
    assert result.modelId == "Loccisano2011_PFAS_Human"
    assert result.features.isMinimalPBPK is True
    assert result.assignment.profileId == "minimal_or_sparse_pbpk"
    assert result.assignment.scaffold == "minimal_pbpk"
    assert result.assignment.routing.elkRouting is False
    assert "MinimalPBPKModelShape" in result.assignment.matchedBy


def test_loccisano_validate(loccisano_text: str) -> None:
    result = validate_ttl(loccisano_text)
    assert result.modelId == "Loccisano2011_PFAS_Human"
    assert result.features.nodeCount >= 4


def test_whole_body_gi_priority(elmasri_text: str) -> None:
    result = layout_assignment_for_ttl(elmasri_text)
    assert result.features.hasBloodPools is True
    assert result.features.hasGIAbsorption is True
    assert result.assignment.profileId in {
        "whole_body_gi_first_pass",
        "whole_body_standard",
        "whole_body_lymph",
        "minimal_or_sparse_pbpk",
    }
    assert result.candidates
    assert result.candidates[0].priority <= result.candidates[-1].priority


def test_profile_candidates_sorted_by_priority(loccisano_text: str) -> None:
    result = layout_assignment_for_ttl(loccisano_text)
    priorities = [candidate.priority for candidate in result.candidates]
    assert priorities == sorted(priorities)
    assert result.assignment.profileId == result.candidates[0].profileId
