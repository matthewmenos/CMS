import type { ApiResult } from "./types";

let csrfToken: string | null = null;

export async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  const result = (await response.json()) as ApiResult<{ csrf_token: string }>;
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
  const result = (await response.json()) as ApiResult<T>;
  if (!response.ok || !result.ok) {
    throw new Error(result.error ?? `Request failed (${response.status})`);
  }
  return result;
}

export function clearCsrfToken(): void {
  csrfToken = null;
}
