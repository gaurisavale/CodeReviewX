"""Entry point for the in-browser demo (Pyodide).

Runs the exact same analyzer, scoring, defect-risk model, explainer and refactor
engine as the API, minus FastAPI and the database. The frontend loads these
Python files into Pyodide and calls `analyze_json` / `demo_json` / `model_json`.
Every function returns a JSON string so nothing Python-specific crosses into JS.
"""
from __future__ import annotations

import json

from ml.model import get_model
from services import llm
from services.pipeline import analyze
from utils.demo_data import SAMPLES

MAX_CODE_KB = 512
VERSION = "3.0.0-browser"


def _error(message: str, status: int, line=None) -> str:
    return json.dumps({"error": {"message": message, "line": line, "status": status}})


def analyze_json(code: str, filename: str = "example.py") -> str:
    if not code.strip():
        return _error("Paste or upload some Python code first.", 422)
    if len(code.encode("utf-8")) > MAX_CODE_KB * 1024:
        return _error(f"File is larger than {MAX_CODE_KB} KB.", 413)
    try:
        result = analyze(code, filename or "example.py")
    except SyntaxError as e:
        return _error(f"Syntax error: {e.msg}", 422, e.lineno)
    ex = llm.fallback(result)
    ex["status_reason"] = "Running in your browser. Using the deterministic explainer."
    result["explanation"] = ex
    result["engine_status"] = {"structural_analyzer": "ok", "interpretation": ex["source"], "model": None,
                               "detail": ex["status_reason"], "version": VERSION}
    return json.dumps(result)


def demo_json(sample: str = "orders") -> str:
    filename, code = SAMPLES.get(sample, SAMPLES["orders"])
    return json.dumps({"filename": filename, "code": code})


def health_json() -> str:
    return json.dumps({"status": "ok", "version": VERSION, "environment": "browser", "llm": "fallback",
                       "ml_model": bool(get_model())})


def model_json() -> str:
    """Same payload as GET /api/model."""
    m = get_model()
    if m is None:
        return _error("Model artifacts not found.", 503)
    meta = m.meta
    models = {k: {"auc": round(v["auc_mean"], 3), "auc_std": round(v["auc_std"], 3), "average_precision": round(v["ap_mean"], 3),
                  "precision_at_20": round(v["p20_mean"], 3), "recall_at_20": round(v["r20_mean"], 3)} for k, v in meta["models"].items()}
    coefs = sorted(meta["coefficients"].items(), key=lambda kv: -abs(kv[1]))
    return json.dumps({**m.card(), "base_rate": round(meta["base_rate"], 4), "per_repo": meta["repos"], "comparison": models,
                       "coefficients": [{"feature": k, "weight": round(v, 3)} for k, v in coefs],
                       "hand_weights": meta["hand_weights"], "learned_weights": meta["learned_weights"],
                       "label_definition": "A function is labelled defective if a later bug-fix commit changed or deleted one of its lines (SZZ-style, message heuristics).",
                       "caveats": ["Labels come from commit-message heuristics and are noisy.", "Trained on 11 open-source Python libraries; may not transfer to other domains.",
                                   "Probability is relative: it is the chance a bug-fix touches the function, among files that a fix touched."]})
