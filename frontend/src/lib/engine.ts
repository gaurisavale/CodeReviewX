// In-browser analysis engine.
// Loads Pyodide (CPython compiled to WebAssembly) and runs the *same* Python analyzer
// as the FastAPI backend, copied into public/engine by scripts/bundle-engine.mjs.
// Used by the static live demo (no server) and as a fallback when the API is unreachable.

const PYODIDE_VERSION = "314.0.8";
const PYODIDE_URL = `https://cdn.jsdelivr.net/npm/pyodide@${PYODIDE_VERSION}/`;
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

type PyFn = (...args: unknown[]) => string;
interface BrowserEngine {
  analyze_json: PyFn;
  demo_json: PyFn;
  health_json: PyFn;
  model_json: PyFn;
}

interface PyodideLike {
  FS: { mkdirTree(p: string): void; writeFile(p: string, data: Uint8Array | string): void };
  runPython(code: string): unknown;
  pyimport(name: string): BrowserEngine;
}

declare global {
  interface Window {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideLike>;
  }
}

let enginePromise: Promise<BrowserEngine> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the Python runtime (Pyodide). Check your connection."));
    document.head.appendChild(s);
  });
}

async function boot(): Promise<BrowserEngine> {
  if (!window.loadPyodide) await loadScript(`${PYODIDE_URL}pyodide.js`);
  const py = await window.loadPyodide!({ indexURL: PYODIDE_URL });
  const root = `${BASE_PATH}/engine/`;
  const { files } = (await (await fetch(`${root}manifest.json`)).json()) as { files: string[] };
  await Promise.all(
    files.map(async (f) => {
      const res = await fetch(root + f);
      if (!res.ok) throw new Error(`engine file missing: ${f}`);
      const data = new Uint8Array(await res.arrayBuffer());
      const dir = "/engine/" + f.split("/").slice(0, -1).join("/");
      py.FS.mkdirTree(dir);
      py.FS.writeFile("/engine/" + f, data);
    })
  );
  py.runPython("import sys; sys.path.insert(0, '/engine'); import browser_engine");
  return py.pyimport("browser_engine");
}

/** Starts loading the engine (about 2 s the first time, cached by the browser after). */
export function getEngine(): Promise<BrowserEngine> {
  if (!enginePromise) {
    enginePromise = boot().catch((e) => {
      enginePromise = null; // allow a retry
      throw e;
    });
  }
  return enginePromise;
}

export class EngineError extends Error {
  status: number;
  line: number | null;
  constructor(message: string, status: number, line: number | null = null) {
    super(message);
    this.status = status;
    this.line = line;
  }
}

/** Calls a browser_engine function and parses its JSON, turning {error} payloads into EngineError. */
export async function callEngine<T>(fn: keyof BrowserEngine, ...args: unknown[]): Promise<T> {
  const engine = await getEngine();
  const out = JSON.parse(engine[fn](...args));
  if (out && out.error) {
    const e = out.error;
    throw new EngineError(e.message + (e.line ? ` (line ${e.line})` : ""), e.status, e.line ?? null);
  }
  return out as T;
}
