# SHACL-Based PBPK Layout Assignment

This project adds a FastAPI backend that validates PBPK Turtle models with SHACL, materializes semantic layout facts, and recommends a representation profile/scaffold for the visualizer.

## Architecture

```mermaid
flowchart TD
  ttl["Input TTL"] --> api["FastAPI validation backend"]
  api --> enrich["Materialize semantic facts"]
  enrich --> shacl["Run SHACL shapes"]
  shacl --> classify["Profile/scaffold assignment"]
  classify --> response["Validation + layout recommendation JSON"]
  response --> ui["Visualizer"]
  ui --> engine["layout/engine.js"]
  engine --> render["JointJS diagram"]
  engine -.-> fallback["Existing JS classifier fallback"]
```

## Components

| Path | Role |
|------|------|
| `ontology/pbpkg-layout-shapes.ttl` | SHACL profile shapes + data-quality constraints |
| `backend/app/main.py` | FastAPI service (`/validate`, `/layout-assignment`) |
| `backend/app/semantic_features.py` | Feature extraction mirroring `classifyModel.js` |
| `backend/app/layout_assignment.py` | Profile candidate discovery + priority selection |
| `visualizer/src/io/layoutAssignmentApi.js` | Browser API client |
| `visualizer/src/layout/engine.js` | Uses backend assignment when provided |

## Running the backend

```bash
pip install -r requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

Health check:

```bash
curl http://127.0.0.1:8000/health
```

Layout assignment for Loccisano:

```bash
curl -X POST http://127.0.0.1:8000/layout-assignment \
  -F ttl_text=@output/oral/ttl/Loccisano.ttl
```

Expected highlights for Loccisano:

- `profileId`: `minimal_or_sparse_pbpk`
- `scaffold`: `minimal_pbpk`
- `routing.elkRouting`: `false`

## Visualizer integration

On TTL upload, the visualizer calls `POST /layout-assignment` before layout.

- **Default dev proxy**: Vite proxies `/api/layout` → `http://127.0.0.1:8000`
- **Override API URL**: set `VITE_LAYOUT_API_URL` (for example `http://127.0.0.1:8000`)

Assignment behavior:

1. The visualizer **requires** a successful `POST /layout-assignment` before rendering. There is no JavaScript profile fallback.
2. If the backend is unavailable or returns an invalid assignment, loading the TTL shows an error (start the API with `./scripts/run_layout_api.sh`).

The sidebar shows **Profile source** as `shacl` (from the backend).

## Profile priority

Multiple SHACL profile shapes may match one model. The backend:

1. Evaluates all profile shape SPARQL constraints against materialized model facts
2. Collects matching candidates
3. Sorts by `pbpkg:profilePriority` (lower = higher priority)
4. Returns the highest-priority assignment
5. Includes all candidates in the API response for debugging

Priority values mirror `config/pbpkg-representation-profiles.json`.

## Tests

Backend:

```bash
pytest backend/tests -q
```

Visualizer smoke tests (backend must be running on port 8000):

```bash
./scripts/run_layout_api.sh   # separate terminal
cd visualizer
npm run build
node scripts/smoke-layout.mjs
node scripts/smoke-layout-assignment.mjs
```

Optional: `LAYOUT_API_URL=http://127.0.0.1:8000` for CLI smoke scripts.

## Design note

SHACL handles **classification and validation**. The JavaScript layout engine still owns geometry, motif expansion, edge routing, and rendering.
