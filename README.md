# PBPK SBML Annotation Pipeline

This prototype converts raw SBML/XML into RDF/Turtle using
[Morph-KGC](https://github.com/morph-kgc/morph-kgc) and an RML mapping.

The pipeline deliberately ignores existing SBML `<annotation>` blocks so it can
work with unannotated/raw SBML files. Optional SBML attributes that are absent
in the XML are not injected with empty defaults; they are skipped in RDF and
reported as warnings in the validation report. Morph-KGC maps optional
attributes only when present, using filtered RML triples maps.

## Inputs

- `euromix.sbml`: example SBML Level 3 model.
- `pbpko.owl`: local PBPK ontology.
- `data/pbpk_term_lookup.csv`: curated first-pass PBPKO matches.

## Run

```bash
sudo apt install python3-venv
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python src/sbml_to_turtle.py
```

## Outputs

- `data/sbml_prepared.xml`: namespace-normalized SBML XML with annotation blocks removed.
- `data/pbpk_annotation_matches.csv`: curated PBPKO matches consumed by Morph-KGC.
- `output/euromix.ttl`: generated RDF/Turtle graph.
- `output/validation_report.txt`: basic completeness and entity-count checks.

## Main Files

- `mappings/sbml_xml_to_rdf.rml.ttl`: RML mapping used by Morph-KGC.
- `mappings/pbpk_annotations.rml.ttl`: RML mapping for PBPKO annotation triples.
- `config/morph_kgc.ini`: Morph-KGC configuration.
- `src/sbml_to_turtle.py`: orchestration, XML preparation, Morph-KGC execution, and validation report.
