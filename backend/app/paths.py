from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
REGISTRY_PATH = REPO_ROOT / "visualizer" / "public" / "pbpkg-registry.json"
PROFILES_PATH = REPO_ROOT / "config" / "pbpkg-representation-profiles.json"
SHAPES_PATH = REPO_ROOT / "ontology" / "pbpkg-layout-shapes.ttl"
ONTOLOGY_PATH = REPO_ROOT / "ontology" / "pbpkg.ttl"
