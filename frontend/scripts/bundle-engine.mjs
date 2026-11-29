// Copies the Python analyzer from ../backend into public/engine so the static
// demo can run it in the browser with Pyodide. Runs automatically before `build`.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.resolve(here, "../../backend");
const out = path.resolve(here, "../public/engine");

export const FILES = [
  "browser_engine.py",
  "analyzers/__init__.py", "analyzers/structural.py", "analyzers/quality.py",
  "services/__init__.py", "services/scoring.py", "services/refactor.py", "services/pipeline.py", "services/llm.py",
  "ml/__init__.py", "ml/model.py", "ml/features.py", "ml/artifacts/risk_model.json", "ml/artifacts/metrics.json",
  "utils/__init__.py", "utils/demo_data.py",
];

rmSync(out, { recursive: true, force: true });
for (const f of FILES) {
  mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  cpSync(path.join(backend, f), path.join(out, f));
}
writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ files: FILES }, null, 1));
console.log(`engine: bundled ${FILES.length} files into public/engine`);
