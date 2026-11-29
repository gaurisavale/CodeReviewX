"""Export the trained risk model to plain JSON (no scikit-learn needed to use it).

The model is a standardised logistic regression, so it is fully described by the
scaler means/scales, the coefficients and the intercept. The JSON copy lets the
analyzer run where scikit-learn is unavailable, such as the in-browser demo (Pyodide).

    python -m ml.export_json      # writes ml/artifacts/risk_model.json
"""
from __future__ import annotations

import json
import os

import joblib

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), "artifacts")


def main() -> None:
    bundle = joblib.load(os.path.join(ART, "risk_model.joblib"))
    pipe = bundle["model"]
    scaler = pipe.named_steps["standardscaler"]
    clf = pipe.named_steps["logisticregression"]
    out = {
        "features": list(bundle["features"]),
        "mean": [float(x) for x in scaler.mean_],
        "scale": [float(x) for x in scaler.scale_],
        "coef": [float(x) for x in clf.coef_[0]],
        "intercept": float(clf.intercept_[0]),
    }
    path = os.path.join(ART, "risk_model.json")
    with open(path, "w") as fh:
        json.dump(out, fh, indent=1)
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
