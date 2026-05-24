#!/usr/bin/env python3
"""Batch-convert oral PBPK models and aggregate PBPKO annotation coverage."""

from __future__ import annotations

import argparse
import statistics
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORAL_ROOT = ROOT / "data" / "oral"
DEFAULT_PREPARED = ROOT / "data" / "sbml_prepared.xml"
DEFAULT_AUTO = ROOT / "data" / "pbpk_annotation_auto.csv"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Batch oral SBML annotation and coverage summary.")
    parser.add_argument("--oral-root", type=Path, default=ORAL_ROOT, help="Root folder with oral SBML models.")
    parser.add_argument("--ttl-dir", type=Path, default=ROOT / "output" / "oral" / "ttl", help="Per-model TTL output.")
    parser.add_argument(
        "--report-dir",
        type=Path,
        default=ROOT / "output" / "oral" / "reports",
        help="Per-model validation reports.",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=ROOT / "output" / "oral" / "batch_summary.txt",
        help="Aggregate batch summary path.",
    )
    parser.add_argument("--config", type=Path, default=ROOT / "config" / "morph_kgc.ini")
    parser.add_argument("--pbpko-index", type=Path, default=ROOT / "data" / "pbpko_term_index.csv")
    parser.add_argument("--synonyms", type=Path, default=ROOT / "data" / "pbpko_synonyms.csv")
    parser.add_argument(
        "--include-review",
        action="store_true",
        help="Materialize review-tier PBPKO matches in TTL (recommended for layout).",
    )
    return parser.parse_args()


def run_model(sbml_path: Path, args: argparse.Namespace) -> dict[str, object]:
    model_name = sbml_path.stem
    ttl_path = args.ttl_dir / f"{model_name}.ttl"
    report_path = args.report_dir / f"{model_name}_validation.txt"
    coverage_path = args.report_dir / f"{model_name}_coverage.txt"

    cmd = [
        sys.executable,
        str(ROOT / "src" / "sbml_to_turtle.py"),
        "--input",
        str(sbml_path),
        "--prepared",
        str(DEFAULT_PREPARED),
        "--annotation-auto",
        str(DEFAULT_AUTO),
        "--pbpko-index",
        str(args.pbpko_index),
        "--synonyms",
        str(args.synonyms),
        "--config",
        str(args.config),
        "--output",
        str(ttl_path),
        "--report",
        str(report_path),
        "--coverage-report",
        str(coverage_path),
    ]
    if args.include_review:
        cmd.append("--include-review")
    result = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    ok = result.returncode == 0

    auto = review = comp_cov = param_cov = 0.0
    if coverage_path.exists():
        text = coverage_path.read_text(encoding="utf-8")
        for line in text.splitlines():
            if line.startswith("Compartments:"):
                parts = line.split("annotated (", 1)
                if len(parts) == 2:
                    comp_cov = float(parts[1].rstrip("%)").split("%", 1)[0])
                if "[auto:" in line:
                    auto += int(line.split("[auto:", 1)[1].split(",", 1)[0].strip())
                    review += int(line.split("review:", 1)[1].split(",", 1)[0].strip())
            if line.startswith("Parameters:"):
                parts = line.split("annotated (", 1)
                if len(parts) == 2:
                    param_cov = float(parts[1].rstrip("%)").split("%", 1)[0])

    triples = 0
    if ok and ttl_path.exists():
        triples = sum(1 for line in ttl_path.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("@"))

    return {
        "model": model_name,
        "ok": ok,
        "stderr": result.stderr.strip(),
        "compartment_coverage_pct": comp_cov,
        "parameter_coverage_pct": param_cov,
        "auto_matches": auto,
        "review_matches": review,
        "triples": triples,
    }


def main() -> int:
    args = parse_args()
    sbml_files = sorted(args.oral_root.rglob("*.sbml"))
    if not sbml_files:
        print(f"No SBML files found under {args.oral_root}", file=sys.stderr)
        return 1

    args.ttl_dir.mkdir(parents=True, exist_ok=True)
    args.report_dir.mkdir(parents=True, exist_ok=True)

    results = [run_model(path, args) for path in sbml_files]
    successes = [r for r in results if r["ok"]]
    failures = [r for r in results if not r["ok"]]

    comp_coverages = [r["compartment_coverage_pct"] for r in successes]
    zero_match = [r["model"] for r in successes if r["auto_matches"] == 0 and r["review_matches"] == 0]

    lines = [
        "Oral batch annotation summary (Phase 2)",
        "========================================",
        f"Models processed: {len(results)}",
        f"Successful conversions: {len(successes)}/{len(results)}",
        "",
    ]
    if comp_coverages:
        lines.extend(
            [
                f"Median compartment coverage: {statistics.median(comp_coverages):.1f}%",
                f"Mean compartment coverage: {statistics.mean(comp_coverages):.1f}%",
            ]
        )
    lines.append(f"Models with 0 auto+review matches: {len(zero_match)}")
    if zero_match:
        lines.append("  " + ", ".join(zero_match[:20]) + (" ..." if len(zero_match) > 20 else ""))

    if failures:
        lines.extend(["", "Failures:"])
        for row in failures:
            lines.append(f"- {row['model']}: {row['stderr'][:200]}")

    lines.extend(["", "Per-model compartment coverage (%), auto+review matches:"])
    for row in sorted(successes, key=lambda r: r["compartment_coverage_pct"], reverse=True):
        lines.append(
            f"  {row['model']}: comp={row['compartment_coverage_pct']:.0f}% "
            f"param={row['parameter_coverage_pct']:.0f}% "
            f"auto={row['auto_matches']} review={row['review_matches']} triples={row['triples']}"
        )

    args.summary.parent.mkdir(parents=True, exist_ok=True)
    args.summary.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(args.summary.read_text(encoding="utf-8"))
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
