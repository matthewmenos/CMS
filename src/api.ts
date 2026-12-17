import type { ApiResult } from "./types";

let csrfToken: string | null = null;

async function readJson<T>(response: Response): Promise<ApiResult<T>> {
  const text = await response.text();
  try {
    return JSON.parse(text) as ApiResult<T>;
  } catch {
    throw new Error(`Server returned ${response.headers.get("content-type")?.includes("text/html") ? "an HTML page" : "a non-JSON response"}.`);
  }
}

export async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  const result = await readJson<{ csrf_token: string }>(response);
  if (!response.ok || !result.data?.csrf_token) {
    throw new Error("Unable to start a secure session.");
  }
  csrfToken = result.data.csrf_token;
  return csrfToken;
}

export async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const headers = new Headers(init?.headers);
  headers.set("X-Requested-With", "XMLHttpRequest");
  if (init?.body) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes((init?.method ?? "GET").toUpperCase())) {
    headers.set("X-CSRF-Token", await getCsrfToken());
  }
  const response = await fetch(path, { credentials: "same-origin", ...init, headers });
  const result = await readJson<T>(response);
  if (!response.ok || !result.ok) {
    throw new Error(result.error ?? `Request failed (${response.status})`);
  }
  return result;
}

export function clearCsrfToken(): void {
  csrfToken = null;
}
