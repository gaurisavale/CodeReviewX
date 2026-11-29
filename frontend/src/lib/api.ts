import { AnalyzeResponse, ModelDetail, ProjectRow, RepoReport, RunRow } from "./types";
import { callEngine, EngineError } from "./engine";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001/api";

// Where analysis runs:
//   "browser"  the Python analyzer runs in the page via Pyodide (static live demo, no server)
//   "api"      the FastAPI backend at NEXT_PUBLIC_API_URL
//   "auto"     (default) use the backend, and fall back to the browser engine if it can't be reached
const MODE = (process.env.NEXT_PUBLIC_ENGINE || "auto") as "browser" | "api" | "auto";
let backendDown = MODE === "browser";

/** True when analysis is running in the browser rather than on the backend. */
export const inBrowserMode = () => backendDown;

const BACKEND_ONLY =
  "This feature needs the CodeReviewX backend (it stores runs in a database). The live demo analyses single files in your browser; run the full app locally to use it (see README).";

async function viaEngine<T>(fn: Parameters<typeof callEngine>[0], ...args: unknown[]): Promise<T> {
  try {
    return await callEngine<T>(fn, ...args);
  } catch (e) {
    if (e instanceof EngineError) throw new ApiError(e.message, e.status);
    throw new ApiError(e instanceof Error ? e.message : "The in-browser engine failed to start.", 0);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function analyzeCode(
  code: string,
  filename: string,
  language: string = "python"
): Promise<AnalyzeResponse> {
  if (backendDown) return viaEngine<AnalyzeResponse>("analyze_json", code, filename);
  let res: Response;
  try {
    res = await fetch(`${BASE}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, filename, language }),
    });
  } catch {
    if (MODE === "auto") {
      backendDown = true;
      return viaEngine<AnalyzeResponse>("analyze_json", code, filename);
    }
    throw new ApiError(
      "Can't reach the CodeReviewX backend. Make sure it's running (see README) at " + BASE,
      0
    );
  }

  if (!res.ok) {
    let detail = "Analysis failed.";
    try {
      const body = await res.json();
      const d = body.detail;
      detail = typeof d === "string" ? d : d?.message ? `${d.message}${d.line ? ` (line ${d.line})` : ""}` : detail;
    } catch {
      // ignore
    }
    throw new ApiError(detail, res.status);
  }

  return res.json();
}

export async function fetchDemoProject(sample = "orders"): Promise<{ filename: string; code: string }> {
  if (!backendDown) {
    try {
      const res = await fetch(`${BASE}/demo?sample=${sample}`);
      if (res.ok) return res.json();
      if (MODE === "api") throw new ApiError("Could not load demo project.", res.status);
    } catch (e) {
      if (MODE === "api") throw e instanceof ApiError ? e : new ApiError("Could not load demo project.", 0);
      backendDown = true;
    }
  }
  return viaEngine("demo_json", sample);
}

export async function fetchEngineStatus(): Promise<Record<string, string>> {
  if (MODE === "browser") return { structural_scanner: "online", ai_engine: "online", analysis_api: "online" };
  try {
    const res = await fetch(`${BASE}/health`);
    if (!res.ok) throw new Error();
    return res.json();
  } catch {
    if (MODE === "auto") {
      backendDown = true;
      return { structural_scanner: "online", ai_engine: "online", analysis_api: "online" };
    }
    return {
      structural_scanner: "offline",
      ai_engine: "offline",
      analysis_api: "offline",
    };
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (backendDown) throw new ApiError(BACKEND_ONLY, 0);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError("Can't reach the CodeReviewX backend at " + BASE, 0);
  }
  if (!res.ok) {
    let msg = "Request failed.";
    try {
      const d = (await res.json()).detail;
      msg = typeof d === "string" ? d : d?.message ?? msg;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const listHistory = (projectId?: number) => request<RunRow[]>(`/history${projectId ? `?project_id=${projectId}` : ""}`);
export const openRun = <T = AnalyzeResponse>(id: number) => request<T>(`/history/${id}`);
export const deleteRun = (id: number) => request<void>(`/history/${id}`, { method: "DELETE" });
export const listProjects = () => request<ProjectRow[]>("/projects");
export const createProject = (name: string, description = "") =>
  request<ProjectRow>("/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, description }) });
export const deleteProject = (id: number) => request<void>(`/projects/${id}`, { method: "DELETE" });
export async function fetchModel(): Promise<ModelDetail> {
  if (backendDown) return viaEngine<ModelDetail>("model_json");
  try {
    return await request<ModelDetail>("/model");
  } catch (e) {
    if (MODE === "auto" && e instanceof ApiError && e.status === 0) {
      backendDown = true;
      return viaEngine<ModelDetail>("model_json");
    }
    throw e;
  }
}
export function analyzeZip(file: File, projectId?: number) {
  const fd = new FormData();
  fd.append("file", file);
  if (projectId) fd.append("project_id", String(projectId));
  return request<RepoReport>("/analyze/zip", { method: "POST", body: fd });
}
export const analyzeGithub = (url: string, projectId?: number) =>
  request<RepoReport>("/analyze/github", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, project_id: projectId ?? null }) });
