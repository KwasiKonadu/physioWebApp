"use client";
// ============ Client API wrapper: session cookies, auto-refresh on 401, typed errors ============

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let onSignedOut: (() => void) | null = null;
export function registerSignOut(fn: () => void) {
  onSignedOut = fn;
}

let refreshPromise: Promise<boolean> | null = null;

// Tabs share the cookies, and each refresh token works once, so tabs take turns.
async function refreshSession(): Promise<boolean> {
  const post = async () => (await fetch("/api/auth/refresh", { method: "POST" })).ok;
  return navigator.locks ? await navigator.locks.request("gmrs-refresh", post) : post();
}

function tryRefresh(): Promise<boolean> {
  refreshPromise ??= refreshSession()
    .catch(() => false)
    .finally(() => {
      setTimeout(() => { refreshPromise = null; }, 100);
    });
  return refreshPromise;
}

export async function apiFetch<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init?.headers as Record<string, string>) || {}),
  };
  let body = init?.body;
  if (init?.json !== undefined) {
    body = JSON.stringify(init.json);
    headers["Content-Type"] = "application/json";
  }

  const doFetch = () => fetch(path, { ...init, headers, body });

  let res = await doFetch();
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    if (await tryRefresh()) res = await doFetch();
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = payload?.error?.message || `Request failed (${res.status})`;
    if (res.status === 401 && !path.startsWith("/api/auth/login")) {
      onSignedOut?.();
    }
    throw new ApiError(res.status, message, payload?.error?.code);
  }
  return payload as T;
}
