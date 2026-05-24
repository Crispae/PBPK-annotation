# PBPK SBML Annotation Pipeline

This prototype converts raw SBML/XML into RDF/Turtle using
[Morph-KGC](https://github.com/morph-kgc/morph-kgc) and an RML mapping.

The pipeline deliberately ignores existing SBML `<annotation>` blocks so it can
work with unannotated/raw SBML files. Optional SBML attributes that are absent
in the XML are not injected with empty defaults; they are skipped in RDF and
reported as warnings in the validation report. Morph-KGC maps optional
attributes only when present, using filtered RML triples maps.

## Phase 2: ontology-driven PBPKO matching

PBPKO annotation uses a **pre-built term index** from `pbpko.owl` plus a curated
synonym file. Matching is tiered (exact abbreviation, normalized label, synonyms,
token overlap, rapidfuzz) and splits results into auto-accepted, review, and
unmapped CSVs. Only auto matches are materialized to RDF by default, with SKOS
`exactMatch` / `closeMatch` and provenance properties.

### One-time bootstrap (ontology update only)

```bash
python src/pbpko_index.py --owl pbpko.owl --output data/pbpko_term_index.csv
```

Commit `data/pbpko_term_index.csv` with the ontology. Do **not** rebuild on every
model conversion.

### Per-model conversion

```bash
python src/sbml_to_turtle.py --input euromix.sbml
```

### Oral batch validation

```bash
python scripts/batch_oral_annotation.py
```

## PBPK compartment graph visualizer

A browser-based tool (Vite + **JointJS** + **elkjs**, I-Adopt-style pipeline) reads generated
Turtle and draws **compartment nodes** plus **flow edges** inferred from transport/metabolism
reactions.

**Layout:** nodes are placed by PBPK semantics on a **literature-inspired scaffold**
(venous | organs | arterial). This is a semantically constrained schematic—not a generic
graph-layout algorithm.

**Routing (default):** PBPK orthogonal circulation templates (`orthogonalRoutes.js`) plus
per-edge ELK for organ–organ links (`elkRoute.js`). Enable **Full-graph ELK** only for experiments
—it often produces spider-like layouts on fixed PBPK scaffolds. Paths use explicit SVG polylines
(`orthogonalPathD`) for sharp 90° corners.

**Editing:** enable **Editable** to drag compartments (and link vertices); **Auto re-route** or
**Re-route** re-runs full-graph ELK from live positions. Options persist in `localStorage`
(`viewerOptions.js`).

- **Schematic mode** (when venous and/or arterial blood pools are detected): venous column
  (left), organs in the center (lung → portal gut → liver → tissues → excretion), arterial
  column (right).
- **Pipeline:** `classifyModel.js` → `layoutPBPK.js` (semantic placement) → `elkRoute.js` +
  `orthogonalRoutes.js` → `jointGraph.js`.
- **Degraded mode** (no blood pools found): simple vertical list only.

```bash
# 1. Generate TTL (if not already present)
python src/sbml_to_turtle.py --input euromix.sbml

# 2. Start visualizer
cd visualizer
npm install
npm run dev
```

Open the URL shown (default http://localhost:5173), then upload `output/euromix.ttl` or any
`output/oral/ttl/*.ttl` file. Use **Export SVG** / **Export PNG** to save the diagram.

Headless smoke test (requires `output/euromix.ttl`):

```bash
cd visualizer && npm install && node scripts/verify-graph.mjs
node scripts/verify-orthogonal.mjs
```

## Inputs

- `euromix.sbml`: example SBML Level 3 model.
- `pbpko.owl`: local PBPK ontology.
- `data/pbpko_term_index.csv`: pre-built PBPKO term index (compartment/parameter classes).
- `data/pbpko_synonyms.csv`: curated aliases for common oral-model terms.
- `data/oral/**/*.sbml`: oral PBPK model collection.

## Run

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python src/sbml_to_turtle.py
```

## Outputs

- `data/sbml_prepared.xml`: namespace-normalized SBML XML with annotation blocks removed.
- `data/pbpk_annotation_auto.csv`: auto-accepted PBPKO matches (Morph-KGC input).
- `data/pbpk_annotation_review.csv`: review queue (confidence 0.60–0.84).
- `data/pbpk_unmapped.csv`: rejected or unmapped elements.
- `output/euromix.ttl`: generated RDF/Turtle graph.
- `output/validation_report.txt`: entity counts, warnings, and coverage summary.
- `output/annotation_coverage.txt`: compartment/parameter annotation coverage.

## Main Files

- `mappings/sbml_xml_to_rdf.rml.ttl`: RML mapping used by Morph-KGC.
- `mappings/pbpk_annotations.rml.ttl`: RML mapping for PBPKO annotation triples.
- `config/morph_kgc.ini`: Morph-KGC configuration.
- `src/sbml_to_turtle.py`: orchestration, XML preparation, Morph-KGC execution, and validation report.
- `src/pbpko_index.py`: one-time OWL → term index builder.
- `src/pbpko_matcher.py`: tiered matcher and coverage reporting.
- `scripts/batch_oral_annotation.py`: batch oral models and coverage metrics.

## Deprecated

- `data/pbpk_term_lookup.csv` — seed source for synonyms; use `--synonyms` instead of `--lookup`.
