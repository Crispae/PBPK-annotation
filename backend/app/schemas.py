from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class LayoutOptions(BaseModel):
    compact: bool | None = None
    scaleByVolume: bool | None = None


class RoutingOptions(BaseModel):
    elkRouting: bool | None = None
    fullGraphElk: bool | None = None


class LayoutAssignment(BaseModel):
    profileId: str
    scaffold: str
    description: str = ""
    layout: LayoutOptions = Field(default_factory=LayoutOptions)
    routing: RoutingOptions = Field(default_factory=RoutingOptions)
    matchedBy: list[str] = Field(default_factory=list)
    priority: int = 999
    source: str = "shacl"
    # Ontology-driven diagramming snapshot (echoed from the registry so the
    # visualizer can verify the backend and frontend agree on layout vocab).
    centerBands: list[dict[str, Any]] = Field(default_factory=list)
    regions: list[dict[str, Any]] = Field(default_factory=list)
    regionOrder: list[str] = Field(default_factory=list)
    scaffoldLayout: dict[str, Any] = Field(default_factory=dict)
    roleToBand: dict[str, str] = Field(default_factory=dict)
    roleToRegion: dict[str, str] = Field(default_factory=dict)


class ValidationMessage(BaseModel):
    severity: str
    message: str
    focusNode: str | None = None
    sourceShape: str | None = None


class SemanticFeatures(BaseModel):
    nodeCount: int = 0
    edgeCount: int = 0
    organCount: int = 0
    tissueCount: int = 0
    unmappedRoleCount: int = 0
    unmappedRoleRatio: float = 0.0
    hasBloodPools: bool = False
    hasVenous: bool = False
    hasArterial: bool = False
    hasLiver: bool = False
    hasPortal: bool = False
    hasGIAbsorption: bool = False
    hasLymph: bool = False
    hasBileLoop: bool = False
    isMinimalPBPK: bool = False
    isWholeBody: bool = False
    focusOrgan: str | None = None
    focusOrgan_set: bool = False


class ProfileCandidate(BaseModel):
    shapeIri: str
    profileId: str
    scaffold: str
    priority: int


class ValidateResponse(BaseModel):
    conforms: bool
    modelId: str | None = None
    features: SemanticFeatures
    validationReport: list[ValidationMessage] = Field(default_factory=list)


class LayoutAssignmentResponse(BaseModel):
    conforms: bool
    modelId: str | None = None
    features: SemanticFeatures
    assignment: LayoutAssignment
    candidates: list[ProfileCandidate] = Field(default_factory=list)
    validationReport: list[ValidationMessage] = Field(default_factory=list)


class DiagramDataResponse(LayoutAssignmentResponse):
    graph: dict[str, Any] = Field(default_factory=dict)
